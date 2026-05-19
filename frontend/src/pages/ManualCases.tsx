import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, FolderPlus, Loader2, Trash2, Upload } from "lucide-react";
import { manualCasesApi, type ManualTestCaseCreateBody } from "@/api/manualCases";
import { useProjectId } from "@/hooks/useProjectId";
import type { ManualCaseFolder, ManualImportPreview, ManualTestCase } from "@/types";
import { cn } from "@/lib/utils";

const MAP_FIELDS: { key: keyof ManualImportColumnMapState; label: string; required?: boolean }[] = [
  { key: "name", label: "Name", required: true },
  { key: "pre_condition", label: "Pre-condition" },
  { key: "test_data", label: "Data" },
  { key: "steps", label: "Steps" },
  { key: "expected_result", label: "Expected result" },
  { key: "priority", label: "Priority" },
  { key: "status", label: "Status" },
];

type ManualImportColumnMapState = {
  name: string;
  pre_condition: string;
  test_data: string;
  steps: string;
  expected_result: string;
  priority: string;
  status: string;
};

const emptyMap = (): ManualImportColumnMapState => ({
  name: "",
  pre_condition: "",
  test_data: "",
  steps: "",
  expected_result: "",
  priority: "",
  status: "",
});

export default function ManualCases() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [newFolderPath, setNewFolderPath] = useState("root");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [form, setForm] = useState<ManualTestCaseCreateBody>({
    folder_id: "",
    name: "",
    pre_condition: "",
    test_data: "",
    steps: "",
    expected_result: "",
    priority: "medium",
    status: "draft",
  });

  const [importFile, setImportFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ManualImportPreview | null>(null);
  const [colMap, setColMap] = useState<ManualImportColumnMapState>(emptyMap());

  const foldersQ = useQuery({
    queryKey: ["manual-folders", projectId],
    queryFn: () => manualCasesApi.listFolders(projectId),
    enabled: !!projectId,
  });

  const folders = foldersQ.data ?? [];
  const selectedFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId),
    [folders, selectedFolderId]
  );

  const casesQ = useQuery({
    queryKey: ["manual-cases", projectId, selectedFolderId],
    queryFn: () => manualCasesApi.listCases(projectId, selectedFolderId || undefined, 1, 200),
    enabled: !!projectId && !!selectedFolderId,
  });

  const createFolderM = useMutation({
    mutationFn: (path: string) => manualCasesApi.createFolder(projectId, path),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["manual-folders"] }),
  });

  const deleteFolderM = useMutation({
    mutationFn: (id: string) => manualCasesApi.deleteFolder(projectId, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["manual-folders"] });
      qc.invalidateQueries({ queryKey: ["manual-cases"] });
      setSelectedFolderId("");
    },
  });

  const createCaseM = useMutation({
    mutationFn: (body: ManualTestCaseCreateBody) => manualCasesApi.createCase(projectId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["manual-cases"] });
      qc.invalidateQueries({ queryKey: ["manual-folders"] });
      setCreateOpen(false);
      setForm({
        folder_id: selectedFolderId,
        name: "",
        pre_condition: "",
        test_data: "",
        steps: "",
        expected_result: "",
        priority: "medium",
        status: "draft",
      });
    },
  });

  const deleteCaseM = useMutation({
    mutationFn: (id: string) => manualCasesApi.deleteCase(projectId, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["manual-cases"] });
      qc.invalidateQueries({ queryKey: ["manual-folders"] });
    },
  });

  const previewM = useMutation({
    mutationFn: (file: File) => manualCasesApi.importPreview(projectId, file),
    onSuccess: (data) => {
      setPreview(data);
      setColMap(emptyMap());
    },
  });

  const importM = useMutation({
    mutationFn: ({ file, map }: { file: File; map: Record<string, string | null> }) =>
      manualCasesApi.importCases(projectId, selectedFolderId, map, file),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["manual-cases"] });
      qc.invalidateQueries({ queryKey: ["manual-folders"] });
      setImportOpen(false);
      setImportFile(null);
      setPreview(null);
      setColMap(emptyMap());
    },
  });

  if (!projectId) {
    return <div className="p-6 text-gray-500">Chọn project trước.</div>;
  }

  const runImport = () => {
    if (!importFile || !selectedFolderId || !colMap.name) return;
    const map: Record<string, string | null> = { name: colMap.name };
    if (colMap.pre_condition) map.pre_condition = colMap.pre_condition;
    if (colMap.test_data) map.test_data = colMap.test_data;
    if (colMap.steps) map.steps = colMap.steps;
    if (colMap.expected_result) map.expected_result = colMap.expected_result;
    if (colMap.priority) map.priority = colMap.priority;
    if (colMap.status) map.status = colMap.status;
    importM.mutate({ file: importFile, map });
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <ClipboardList className="w-8 h-8 text-indigo-600" />
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Manual test cases</h1>
          <p className="text-sm text-gray-500">
            Chọn folder trước khi tạo case hoặc upload CSV/XLSX. Đường dẫn folder dạng{" "}
            <code className="bg-gray-100 px-1 rounded">root/login</code>,{" "}
            <code className="bg-gray-100 px-1 rounded">root/cards/cardA</code>, …
          </p>
        </div>
      </div>

      {/* Folders */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h2 className="font-medium text-gray-800">Folders</h2>
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-gray-500 block mb-1">Đường dẫn folder mới</label>
            <input
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              value={newFolderPath}
              onChange={(e) => setNewFolderPath(e.target.value)}
              placeholder="root/feature-x"
            />
          </div>
          <button
            type="button"
            disabled={createFolderM.isPending}
            onClick={() => createFolderM.mutate(newFolderPath.trim())}
            className="inline-flex items-center gap-2 bg-gray-900 text-white text-sm px-4 py-2 rounded-lg hover:bg-gray-800 disabled:opacity-50"
          >
            {createFolderM.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderPlus className="w-4 h-4" />}
            Tạo folder
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {foldersQ.isLoading && <Loader2 className="w-5 h-5 animate-spin text-gray-400" />}
          {folders.map((f: ManualCaseFolder) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSelectedFolderId(f.id)}
              className={cn(
                "text-left text-sm px-3 py-2 rounded-lg border transition-colors max-w-full",
                selectedFolderId === f.id
                  ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                  : "border-gray-200 hover:border-gray-300 bg-white"
              )}
            >
              <div className="font-medium truncate" title={f.path}>
                {f.path}
              </div>
              <div className="text-xs text-gray-500">{f.case_count} cases</div>
            </button>
          ))}
        </div>
        {selectedFolder && (
          <button
            type="button"
            className="text-sm text-red-600 hover:underline"
            onClick={() => {
              if (confirm(`Xóa folder "${selectedFolder.path}" và mọi case bên trong?`)) {
                deleteFolderM.mutate(selectedFolder.id);
              }
            }}
          >
            Xóa folder đang chọn
          </button>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!selectedFolderId}
          onClick={() => {
            setForm((s) => ({ ...s, folder_id: selectedFolderId }));
            setCreateOpen(true);
          }}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm disabled:opacity-40"
        >
          Tạo test case (UI)
        </button>
        <button
          type="button"
          disabled={!selectedFolderId}
          onClick={() => setImportOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm disabled:opacity-40"
        >
          <Upload className="w-4 h-4" /> Upload CSV / XLSX
        </button>
      </div>

      {!selectedFolderId && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Chọn một folder phía trên để xem danh sách test case và để bật tạo / upload.
        </p>
      )}

      {/* Table */}
      {selectedFolderId && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2 border-b border-gray-100 text-sm text-gray-600">
            Folder: <span className="font-mono text-gray-900">{selectedFolder?.path}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="text-left px-3 py-2">Name</th>
                  <th className="text-left px-3 py-2">Priority</th>
                  <th className="text-left px-3 py-2">Status</th>
                  <th className="w-16" />
                </tr>
              </thead>
              <tbody>
                {casesQ.isLoading && (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-gray-400">
                      <Loader2 className="w-6 h-6 animate-spin inline" />
                    </td>
                  </tr>
                )}
                {(casesQ.data?.items ?? []).map((c: ManualTestCase) => (
                  <tr key={c.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 font-medium text-gray-900 max-w-md truncate" title={c.name}>
                      {c.name}
                    </td>
                    <td className="px-3 py-2">{c.priority}</td>
                    <td className="px-3 py-2">{c.status}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="text-red-500 hover:text-red-700 p-1"
                        title="Xóa"
                        onClick={() => {
                          if (confirm("Xóa test case này?")) deleteCaseM.mutate(c.id);
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal create */}
      {createOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-3 shadow-xl">
            <h3 className="font-semibold text-lg">Tạo manual test case</h3>
            <Field label="Name *" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} />
            <Field
              label="Pre-condition"
              value={form.pre_condition ?? ""}
              onChange={(v) => setForm((s) => ({ ...s, pre_condition: v }))}
            />
            <Field label="Data" value={form.test_data ?? ""} onChange={(v) => setForm((s) => ({ ...s, test_data: v }))} />
            <Field label="Steps" value={form.steps ?? ""} onChange={(v) => setForm((s) => ({ ...s, steps: v }))} textarea />
            <Field
              label="Expected result"
              value={form.expected_result ?? ""}
              onChange={(v) => setForm((s) => ({ ...s, expected_result: v }))}
              textarea
            />
            <div>
              <label className="text-xs text-gray-500">Priority</label>
              <select
                className="w-full border border-gray-200 rounded-lg px-3 py-2 mt-1"
                value={form.priority}
                onChange={(e) => setForm((s) => ({ ...s, priority: e.target.value as ManualTestCaseCreateBody["priority"] }))}
              >
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500">Status</label>
              <select
                className="w-full border border-gray-200 rounded-lg px-3 py-2 mt-1"
                value={form.status}
                onChange={(e) => setForm((s) => ({ ...s, status: e.target.value as ManualTestCaseCreateBody["status"] }))}
              >
                <option value="draft">draft</option>
                <option value="official">official</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="px-4 py-2 text-sm text-gray-600" onClick={() => setCreateOpen(false)}>
                Hủy
              </button>
              <button
                type="button"
                disabled={!form.name.trim() || createCaseM.isPending}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm disabled:opacity-40"
                onClick={() => createCaseM.mutate({ ...form, folder_id: selectedFolderId })}
              >
                {createCaseM.isPending ? "Đang lưu…" : "Lưu"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal import */}
      {importOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <h3 className="font-semibold text-lg">Upload CSV / XLSX</h3>
            <p className="text-sm text-gray-500">Folder đích: {selectedFolder?.path}</p>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setImportFile(f ?? null);
                setPreview(null);
              }}
            />
            <button
              type="button"
              disabled={!importFile || previewM.isPending}
              className="text-sm text-indigo-600 hover:underline disabled:opacity-40"
              onClick={() => importFile && previewM.mutate(importFile)}
            >
              {previewM.isPending ? "Đang đọc file…" : "Xem header & mẫu dòng"}
            </button>

            {preview && (
              <div className="space-y-3 border-t border-gray-100 pt-3">
                <p className="text-sm font-medium text-gray-700">Ánh xạ cột → trường hệ thống</p>
                {MAP_FIELDS.map(({ key, label, required }) => (
                  <div key={key}>
                    <label className="text-xs text-gray-500">
                      {label}
                      {required ? " *" : ""}
                    </label>
                    <select
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 mt-1 text-sm"
                      value={colMap[key]}
                      onChange={(e) => setColMap((m) => ({ ...m, [key]: e.target.value }))}
                    >
                      <option value="">—</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h || "(empty)"}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={!colMap.name || importM.isPending}
                  className="w-full py-2 rounded-lg bg-indigo-600 text-white text-sm disabled:opacity-40"
                  onClick={runImport}
                >
                  {importM.isPending ? "Đang import…" : "Import vào folder đã chọn"}
                </button>
                {importM.isSuccess && importM.data && (
                  <p className="text-sm text-green-700">
                    Đã tạo {importM.data.created_count}, bỏ qua {importM.data.skipped_count}.
                  </p>
                )}
                {importM.isError && (
                  <p className="text-sm text-red-600">{(importM.error as Error)?.message ?? "Lỗi import"}</p>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button type="button" className="px-4 py-2 text-sm text-gray-600" onClick={() => setImportOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  textarea,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  textarea?: boolean;
}) {
  const cls = "w-full border border-gray-200 rounded-lg px-3 py-2 mt-1 text-sm";
  return (
    <div>
      <label className="text-xs text-gray-500">{label}</label>
      {textarea ? (
        <textarea className={cls} rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={cls} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
