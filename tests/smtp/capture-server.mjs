import fs from "node:fs";
import net from "node:net";
import path from "node:path";

const port = Number(process.argv[2] || 2526);
const outputFile = path.resolve(process.argv[3] || "test-artifacts/smtp-captured.jsonl");
fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, "", "utf8");

const server = net.createServer((socket) => {
  let buffer = "";
  let inData = false;
  let envelope = { from: "", to: [] };

  const reply = (line) => socket.write(`${line}\r\n`);
  reply("220 study-os.test ESMTP local capture ready");

  function processBuffer() {
    if (!inData) {
      let lineEnd;
      while ((lineEnd = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const upper = line.toUpperCase();

        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-study-os.test\r\n250-8BITMIME\r\n250-SMTPUTF8\r\n250 SIZE 5242880\r\n");
        } else if (upper.startsWith("MAIL FROM:")) {
          envelope = { from: line.slice(10).trim(), to: [] };
          reply("250 2.1.0 OK");
        } else if (upper.startsWith("RCPT TO:")) {
          envelope.to.push(line.slice(8).trim());
          reply("250 2.1.5 OK");
        } else if (upper === "DATA") {
          inData = true;
          reply("354 End data with <CR><LF>.<CR><LF>");
          processBuffer();
          return;
        } else if (upper === "RSET") {
          envelope = { from: "", to: [] };
          reply("250 2.0.0 OK");
        } else if (upper === "NOOP") {
          reply("250 2.0.0 OK");
        } else if (upper === "QUIT") {
          reply("221 2.0.0 Bye");
          socket.end();
          return;
        } else {
          reply("250 2.0.0 OK");
        }
      }
    }

    if (inData) {
      const endMarker = buffer.indexOf("\r\n.\r\n");
      if (endMarker < 0) return;
      let raw = buffer.slice(0, endMarker);
      buffer = buffer.slice(endMarker + 5);
      raw = raw
        .split("\r\n")
        .map((line) => (line.startsWith("..") ? line.slice(1) : line))
        .join("\r\n");
      fs.appendFileSync(
        outputFile,
        `${JSON.stringify({ from: envelope.from, to: envelope.to, receivedAt: new Date().toISOString(), raw })}\n`,
        "utf8",
      );
      envelope = { from: "", to: [] };
      inData = false;
      reply("250 2.0.0 queued as local-capture");
      processBuffer();
    }
  }

  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    processBuffer();
  });
  socket.on("error", () => undefined);
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(JSON.stringify({ message: "smtp_capture_listening", port, outputFile }) + "\n");
});
