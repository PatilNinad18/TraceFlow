const languages: Record<string, { editor: string; label: string }> = {
  js: { editor: "javascript", label: "JS" },
  jsx: { editor: "javascript", label: "JS" },
  mjs: { editor: "javascript", label: "JS" },
  cjs: { editor: "javascript", label: "JS" },
  ts: { editor: "typescript", label: "TS" },
  tsx: { editor: "typescript", label: "TS" },
  mts: { editor: "typescript", label: "TS" },
  cts: { editor: "typescript", label: "TS" },
  py: { editor: "python", label: "PY" },
  pyi: { editor: "python", label: "PY" },
  java: { editor: "java", label: "JAVA" },
  go: { editor: "go", label: "GO" },
  rs: { editor: "rust", label: "RS" },
  c: { editor: "c", label: "C" },
  h: { editor: "cpp", label: "H" },
  cc: { editor: "cpp", label: "C++" },
  cpp: { editor: "cpp", label: "C++" },
  cxx: { editor: "cpp", label: "C++" },
  hh: { editor: "cpp", label: "H++" },
  hpp: { editor: "cpp", label: "H++" },
  hxx: { editor: "cpp", label: "H++" },
};

export function fileLanguage(path: string) {
  const extension = path.split(".").at(-1)?.toLowerCase() ?? "";
  return Object.hasOwn(languages, extension)
    ? languages[extension]
    : { editor: "plaintext", label: "FILE" };
}
