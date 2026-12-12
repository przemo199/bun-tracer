export interface SourceLocation {
  readonly line: number;
  readonly column: number;
}

export class SceneError extends Error {
  readonly source: string;
  readonly location: SourceLocation | null;

  constructor(source: string, message: string, location: SourceLocation | null = null) {
    const prefix = location !== null ? `${source}:${location.line}:${location.column}` : source;
    super(`${prefix}: ${message}`);
    this.name = "SceneError";
    this.source = source;
    this.location = location;
  }
}
