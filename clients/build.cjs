const fs = require("node:fs");
const cp = require("node:child_process");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");

const origin = new URL(process.env.STUDY_OS_ORIGIN);
if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" ||
    origin.search || origin.hash) throw Error("Set STUDY_OS_ORIGIN to an HTTPS origin");
const tools = path.resolve(process.env.STUDY_OS_TOOLS || "var/pack-tools");
const java = path.resolve(process.env.JAVA_HOME, "bin");
const build = path.resolve("var/client-build");
const out = path.resolve("var/client-release");
const key = path.resolve(process.env.STUDY_OS_KEYSTORE || "var/study-os-release.p12");
const androidVersion = "1.0.1";
const tool = (name) => path.join(tools, "android-15", name);
const files = ["StudyOS.exe", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll",
  "WebView2Loader.dll", "LICENSE.txt", "NOTICE.txt"];

function run(exe, args, cwd = build) {
  cp.execFileSync(exe, args, { cwd, stdio: "inherit", windowsHide: true });
}
function jdk(exe, ...args) { run(path.join(java, exe + ".exe"), args); }
function file(name) { return path.join(build, name); }

async function main() {
  for (const dir of [build, out, file("res/drawable-nodpi"), file("classes")]) fs.mkdirSync(dir, {recursive: true});
  const icon = await sharp("apps/web/public/favicon.svg", { density: 400 }).resize(256, 256).png().toBuffer();
  fs.writeFileSync(file("res/drawable-nodpi/icon.png"), icon);
  const ico = Buffer.alloc(22);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(1, 4);
  ico.writeUInt16LE(1, 10);
  ico.writeUInt16LE(32, 12);
  ico.writeUInt32LE(icon.length, 14);
  ico.writeUInt32LE(22, 18);
  fs.writeFileSync(file("icon.ico"), Buffer.concat([ico, icon]));

  if (!process.argv.includes("--android-only")) {
    const csc = path.resolve(process.env.SystemRoot, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
    const compile = (output, args) => run(csc, [
      "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/win32icon:icon.ico", "/out:" + output,
      "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll", "/reference:Microsoft.CSharp.dll", ...args,
    ]);
    for (const name of files.slice(1)) {
      const dir = name.startsWith("Microsoft.") ? "lib/net462" : name.endsWith(".dll") ? "runtimes/win-x64/native" : "";
      fs.copyFileSync(path.join(tools, dir, name), file(name));
    }
    fs.writeFileSync(file("BuildConfig.cs"), 'internal static class BuildConfig { public const string Origin = "' + origin.origin + '/"; }');
    compile(files[0], [path.resolve("clients/windows/StudyOS.cs"), "BuildConfig.cs",
      "/reference:" + files[1], "/reference:" + files[2]]);
    compile(path.join(out, "StudyOS-Windows-x64-Setup.exe"), [
      path.resolve("clients/windows/Setup.cs"), ...files.map(f => "/resource:" + f + "," + f),
    ]);

  }

  const jar = path.join(tools, "android-35-ext15/android.jar");
  const aapt = tool("aapt2.exe");
  run(aapt, ["compile", "--dir", "res", "-o", "res.zip"]);
  run(aapt, ["link", "-I", jar, "--manifest", path.resolve("clients/android/AndroidManifest.xml"),
    "--min-sdk-version", "26", "--target-sdk-version", "35", "--version-code", "2", "--version-name", androidVersion,
    "-o", "base.apk", "res.zip"]);
  fs.writeFileSync(file("BuildConfig.java"), 'package com.roox70.studyos; final class BuildConfig { static final String ORIGIN = "' + origin.origin + '"; }');
  jdk("javac", "--release", "8", "-encoding", "UTF-8", "-classpath", jar, "-d", "classes",
    path.resolve("clients/android/MainActivity.java"), "BuildConfig.java");
  jdk("jar", "cf", "classes.jar", "-C", "classes", ".");
  jdk("java", "-cp", tool("lib/d8.jar"), "com.android.tools.r8.D8", "--min-api", "26", "--lib", jar,
    "--output", ".", "classes.jar");
  jdk("jar", "uf", "base.apk", "classes.dex");
  run(tool("zipalign.exe"), ["-f", "4", "base.apk", "aligned.apk"]);
  if (!process.env.STUDY_OS_KEY_PASSWORD) throw Error("Set STUDY_OS_KEY_PASSWORD");
  if (!fs.existsSync(key)) {
    if (process.env.STUDY_OS_NEW_KEY !== "1") throw Error("Missing Android signing key");
    jdk("keytool", "-genkeypair", "-alias", "studyos", "-keyalg", "RSA", "-keysize", "3072",
      "-validity", "10000", "-storetype", "PKCS12", "-dname", "CN=STUDY OS", "-keystore", key,
      "-storepass:env", "STUDY_OS_KEY_PASSWORD");
  }
  const apk = path.join(out, "StudyOS-Android.apk");
  jdk("java", "-jar", tool("lib/apksigner.jar"), "sign", "--ks", key, "--ks-key-alias", "studyos",
    "--ks-pass", "env:STUDY_OS_KEY_PASSWORD", "--out", apk, "aligned.apk");
  const outputs = ["StudyOS-Android.apk"];
  if (!process.argv.includes("--android-only")) outputs.push("StudyOS-Windows-x64-Setup.exe");
  const sums = outputs.map(name => {
    const bytes = fs.readFileSync(path.join(out, name));
    console.log(name, bytes.length);
    return crypto.createHash("sha256").update(bytes).digest("hex") + "  " + name;
  });
  fs.writeFileSync(path.join(out, "SHA256SUMS.txt"), sums.join("\n") + "\n");
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
