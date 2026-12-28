using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Setup
{
    const string Name = "STUDY OS";
    const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\StudyOS";
    static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StudyOS", "App");
    static readonly string Link = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk");
    static readonly string[] Files = { "StudyOS.exe", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll",
        "WebView2Loader.dll", "LICENSE.txt", "NOTICE.txt" };

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        bool remove = args.Length == 1 && args[0] == "/uninstall";
        string prompt = remove ? "卸载 STUDY OS？本地浏览器数据会保留。" : "将 STUDY OS 安装到当前用户并创建开始菜单快捷方式？";
        if (MessageBox.Show(prompt, Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        try {
            if (remove) {
                foreach (var file in Files) File.Delete(Path.Combine(Folder, file));
                File.Delete(Link);
                Registry.CurrentUser.DeleteSubKey(RegistryPath, false);
                MessageBox.Show("STUDY OS 已卸载。", Name);
                return;
            }
            Directory.CreateDirectory(Folder);
            foreach (var file in Files) {
                using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream(file))
                using (var dest = File.Create(Path.Combine(Folder, file))) source.CopyTo(dest);
            }
            var exe = Path.Combine(Folder, Files[0]);
            var uninstall = Path.Combine(Folder, "Uninstall.exe");
            File.Copy(Application.ExecutablePath, uninstall, true);
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic shortcut = shell.CreateShortcut(Link);
            shortcut.TargetPath = exe;
            shortcut.WorkingDirectory = Folder;
            shortcut.Save();
            using (var key = Registry.CurrentUser.CreateSubKey(RegistryPath)) {
                key.SetValue("DisplayName", Name);
                key.SetValue("DisplayVersion", "1.0.0");
                key.SetValue("DisplayIcon", exe);
                key.SetValue("InstallLocation", Folder);
                key.SetValue("UninstallString", "\"" + uninstall + "\" /uninstall");
                key.SetValue("NoModify", 1);
                key.SetValue("NoRepair", 1);
            }
            if (MessageBox.Show("安装完成。现在打开 STUDY OS？", Name, MessageBoxButtons.YesNo) == DialogResult.Yes)
                Process.Start(exe);
        } catch (Exception ex) {
            MessageBox.Show("请关闭正在运行的 STUDY OS 后重试。\n" + ex.Message, Name);
            Environment.ExitCode = 1;
        }
    }
}
