import { getSupabaseAdmin } from "@utils/supabaseAdmin";
import { requireAdminUser } from "@utils/supabaseServerAuth";
import { attachDocumentDescriptions } from "@utils/immigration/documentDescriptions";

const formatDbError = (err) =>
  [err?.message, err?.details, err?.hint, err?.code ? `code ${err.code}` : null]
    .filter(Boolean)
    .join(" | ");

export default async function handler(req, res) {
  if (!(await requireAdminUser(req, res))) return;

  const fileId = req.query.id;
  if (!fileId) {
    return res.status(400).json({ error: "Missing id query parameter." });
  }

  try {
    const supabase = getSupabaseAdmin();
    const [fileRes, tasksRes, docsRes, formRes] = await Promise.all([
      supabase.from("files").select("*").eq("id", fileId).single(),
      supabase.from("tasks").select("*").eq("file_id", fileId),
      supabase
        .from("documents")
        .select("*")
        .eq("file_id", fileId)
        .eq("is_deleted", false)
        .order("category", { ascending: false }),
      supabase.from("client_forms").select("*").eq("file_id", fileId).single(),
    ]);

    if (fileRes.error) {
      if (fileRes.error.code === "PGRST116") {
        return res.status(404).json({ error: `File not found: ${fileId}` });
      }
      return res
        .status(500)
        .json({ error: `Failed to load file: ${formatDbError(fileRes.error)}` });
    }

    const partErrors = [];
    if (tasksRes.error) partErrors.push(`tasks: ${formatDbError(tasksRes.error)}`);
    if (docsRes.error) partErrors.push(`documents: ${formatDbError(docsRes.error)}`);
    if (formRes.error) partErrors.push(`client_forms: ${formatDbError(formRes.error)}`);

    if (partErrors.length > 0) {
      return res
        .status(500)
        .json({ error: `Failed to load file details: ${partErrors.join("; ")}` });
    }

    return res.status(200).json({
      file: fileRes.data,
      tasks: tasksRes.data,
      documents: attachDocumentDescriptions(docsRes.data, fileRes.data?.type),
      clientForm: formRes.data,
    });
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to load file." });
  }
}
