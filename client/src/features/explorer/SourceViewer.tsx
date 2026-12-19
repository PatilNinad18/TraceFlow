import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
export default function SourceViewer({
  path,
  content,
}: {
  path: string;
  content: string;
}) {
  return (
    <Editor
      height="520px"
      theme="vs-dark"
      language={/\.tsx?$/.test(path) ? "typescript" : "javascript"}
      value={content}
      options={{
        readOnly: true,
        minimap: { enabled: false },
        fontSize: 13,
        automaticLayout: true,
      }}
    />
  );
}
