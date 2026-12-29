# STUDY OS 安装版

[下载 Android APK 和 Windows x64 安装程序](https://github.com/ROOx70/study-os/releases/latest)

客户端使用系统 WebView 打开线上 STUDY OS。两端沿用网站账号和服务器数据，使用时需要联网。浏览器本地的模型配置和草稿独立保存。

- Android 8.0 及以上，需启用 Android System WebView。支持系统返回键及文件选择。全屏时从屏幕边缘滑动可暂时显示系统栏。题库导出等 blob 下载请使用浏览器。
- Windows 10/11 x64，需 .NET Framework 4.8 和 Microsoft Edge WebView2 Runtime。安装到当前用户的本地应用目录，添加开始菜单快捷方式和系统卸载入口。卸载时保留 WebView 数据。安装程序没有 Authenticode 签名。

## 在 Windows 上构建

使用 Node 24、项目现有 sharp 依赖、JDK 21 和 .NET Framework 64 位 C# 编译器。将以下官方压缩包解压至同一个本地目录，保留内部路径。默认使用 var/pack-tools，可通过 STUDY_OS_TOOLS 指定其他路径。

- Android SDK Build Tools 35.0.0 Windows 版，build-tools_r35_windows.zip。
- Android 35 SDK 平台，platform-35-ext15_r01.zip。
- Microsoft.Web.WebView2 1.0.4402.50 NuGet 包。

在仓库根目录设置 JAVA_HOME、STUDY_OS_ORIGIN（仅 HTTPS 来源）、STUDY_OS_KEY_PASSWORD 和 STUDY_OS_KEYSTORE（默认 var/study-os-release.p12）。首次生成密钥时设置 STUDY_OS_NEW_KEY=1。更新时使用原密钥并递增 APK version-code。原始签名材料和密码须在仓库外安全备份。

运行 `node clients/build.cjs`（只构建 Android 时加 `--android-only`），产物位于 var/client-release。上传 APK、EXE 和 SHA256SUMS.txt 即可。安装包包含连接地址，源码以构建参数指定地址。
