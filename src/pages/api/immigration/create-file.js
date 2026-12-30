import { getSupabaseAdmin } from "@utils/supabaseAdmin";
import { BLUEPRINTS, populateSection } from "@utils/immigration/blueprints";
import { requireAdminUser } from "@utils/supabaseServerAuth";

const formatDbError = (err) =>
  [err?.message, err?.details, err?.hint, err?.code ? `code ${err.code}` : null]
    .filter(Boolean)
    .join(" | ");

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end("Method Not Allowed");
  }

  if (!(await requireAdminUser(req, res))) return;

  let fileId = null;

  try {
    const supabase = getSupabaseAdmin();
    const { name, type } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Client name is required." });
    }

    // 1. Locate the blueprint rules before creating anything.
    const blueprint = BLUEPRINTS[type];
    if (!blueprint) {
      return res.status(400).json({ error: `Blueprint template missing for type: ${type}` });
    }

    // 2. Create the parent File record
    const { data: fileData, error: fileError } = await supabase
      .from("files")
      .insert([{ name, type, status: "Initiated" }])
      .select()
      .single();

    if (fileError) throw new Error(`File insert failed: ${formatDbError(fileError)}`);
    fileId = fileData.id;

    const tasksToInsert = blueprint.tasks.map((task) => ({
      file_id: fileId,
      label: task.label,
      description: task.description || "",
      is_completed: false,
    }));

    const docsToInsert = blueprint.documents.map((doc) => ({
      file_id: fileId,
      label: doc.label,
      category: doc.category,
      is_completed: false,
    }));

    const combinedFormSections = [
      ...blueprint.questionnaire.defaultSections.map(populateSection),
      ...blueprint.questionnaire.optionalSections.map(populateSection),
    ];

    // 3. Batch insert everything concurrently; inspect every result.
    const insertSpecs = [];

    if (tasksToInsert.length > 0) {
      insertSpecs.push({ name: "tasks", promise: supabase.from("tasks").insert(tasksToInsert) });
    }
    if (docsToInsert.length > 0) {
      insertSpecs.push({
        name: "documents",
        promise: supabase.from("documents").insert(docsToInsert),
      });
    }

    insertSpecs.push({
      name: "client_forms",
      promise: supabase.from("client_forms").insert([
        {
          file_id: fileId,
          sections: combinedFormSections,
        },
      ]),
    });

    const results = await Promise.all(insertSpecs.map((spec) => spec.promise));
    const failures = results
      .map((result, index) => ({ part: insertSpecs[index].name, error: result?.error }))
      .filter((entry) => entry.error);

    if (failures.length > 0) {
      const detail = failures
        .map((failure) => `${failure.part}: ${formatDbError(failure.error)}`)
        .join("; ");
      throw new Error(`Related inserts failed: ${detail}`);
    }

    return res.status(201).json(fileData);
  } catch (error) {
    // Best-effort rollback so no partial file record is left behind.
    const supabase = getSupabaseAdmin();
    const cleanupErrors = [];
    if (fileId) {
      for (const table of ["tasks", "documents", "client_forms"]) {
        const { error: cleanupError } = await supabase.from(table).delete().eq("file_id", fileId);
        if (cleanupError) cleanupErrors.push(`${table}: ${formatDbError(cleanupError)}`);
      }
      const { error: fileCleanupError } = await supabase.from("files").delete().eq("id", fileId);
      if (fileCleanupError) cleanupErrors.push(`files: ${formatDbError(fileCleanupError)}`);
    }
    const message = error?.message || "Unknown error creating file.";
    const cleanupNote = cleanupErrors.length
      ? ` Cleanup also failed (${cleanupErrors.join("; ")}) — check for orphan records for file ${fileId}.`
      : "";
    return res.status(500).json({ error: `Failed to create file: ${message}${cleanupNote}` });
  }
}
