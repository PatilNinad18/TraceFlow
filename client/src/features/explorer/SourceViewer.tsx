import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import TypeScriptWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";
self.MonacoEnvironment = {
  getWorker: (_moduleId, label) =>
    ["typescript", "javascript"].includes(label)
      ? new TypeScriptWorker()
      : new EditorWorker(),
};
loader.config({ monaco });
monaco.editor.defineTheme("traceflow-obsidian", {
  base: "vs-dark",
  inherit: true,
  rules: [{ token: "comment", foreground: "969087" }],
  colors: {
    "editor.background": "#171614",
    "editor.foreground": "#EAE6DF",
    "editorLineNumber.foreground": "#716D66",
    "editorLineNumber.activeForeground": "#D6B68C",
    "editor.selectionBackground": "#54402D",
    "editor.lineHighlightBackground": "#262522",
    "editorIndentGuide.background1": "#37342F",
  },
});
export default function SourceViewer({
  path,
  content,
}: {
  path: string;
  content: string;
}) {
  return (
    <div className="editor-host">
      <Editor
        height="100%"
        theme="traceflow-obsidian"
        language={
          /\.(?:[cm]?ts|tsx)$/i.test(path) ? "typescript" : "javascript"
        }
        value={content}
        options={{
          readOnly: true,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", monospace',
          lineHeight: 22,
          automaticLayout: true,
        }}
      />
    </div>
  );
}
