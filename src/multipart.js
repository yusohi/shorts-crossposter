export async function readMultipartForm(request) {
  const contentType = request.headers["content-type"] ?? "";
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundaryMatch) throw new Error("Missing multipart boundary.");

  const boundary = `--${boundaryMatch[1] ?? boundaryMatch[2]}`;
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);

  const body = Buffer.concat(chunks);
  const parts = body.toString("binary").split(boundary).slice(1, -1);
  const fields = {};
  const files = {};

  for (const part of parts) {
    const trimmed = part.replace(/^\r\n/, "").replace(/\r\n$/, "");
    const separatorIndex = trimmed.indexOf("\r\n\r\n");
    if (separatorIndex === -1) continue;

    const rawHeaders = trimmed.slice(0, separatorIndex);
    const rawContent = trimmed.slice(separatorIndex + 4);
    const disposition = rawHeaders.match(/content-disposition:\s*form-data;([^\r\n]+)/i);
    if (!disposition) continue;

    const name = matchHeaderValue(disposition[1], "name");
    const fileName = matchHeaderValue(disposition[1], "filename");
    const content = Buffer.from(rawContent, "binary");

    if (fileName) {
      files[name] = {
        fileName,
        contentType: rawHeaders.match(/content-type:\s*([^\r\n]+)/i)?.[1] ?? "application/octet-stream",
        buffer: content
      };
    } else {
      fields[name] = content.toString("utf8");
    }
  }

  return { fields, files };
}

function matchHeaderValue(header, key) {
  return header.match(new RegExp(`${key}="([^"]*)"`, "i"))?.[1] ?? null;
}
