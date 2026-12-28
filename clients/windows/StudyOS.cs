using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class StudyWindow : Form
{
    private readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill };
    private readonly Uri origin = new Uri(BuildConfig.Origin);

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new StudyWindow());
    }

    public StudyWindow()
    {
        Text = "STUDY OS";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1220, 870);
        MinimumSize = new Size(390, 460);
        Controls.Add(browser);
        Shown += Initialize;
    }

    private bool Trusted(string address)
    {
        Uri target;
        return Uri.TryCreate(address, UriKind.Absolute, out target) &&
            target.Scheme == Uri.UriSchemeHttps && target.Host == origin.Host &&
            target.Port == origin.Port && target.UserInfo.Length == 0;
    }

    private void OpenExternal(string address)
    {
        Uri url;
        if (!Uri.TryCreate(address, UriKind.Absolute, out url) ||
            (url.Scheme != "http" && url.Scheme != "https")) return;
        try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
        catch { MessageBox.Show("无法打开系统浏览器。", Text); }
    }

    private async void Initialize(object sender, EventArgs args)
    {
        try {
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StudyOS", "WebData");
            var env = await CoreWebView2Environment.CreateAsync(null, folder);
            await browser.EnsureCoreWebView2Async(env);
            var web = browser.CoreWebView2;
            web.Settings.AreDevToolsEnabled = false;
            web.NavigationStarting += (s, e) => {
                if (!Trusted(e.Uri)) { e.Cancel = true; OpenExternal(e.Uri); }
            };
            web.NewWindowRequested += (s, e) => {
                e.Handled = true;
                if (Trusted(e.Uri)) web.Navigate(e.Uri);
                else OpenExternal(e.Uri);
            };
            web.NavigationCompleted += (s, e) => {
                if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled &&
                    MessageBox.Show("无法连接 STUDY OS，请检查网络后重试。", Text, MessageBoxButtons.RetryCancel) == DialogResult.Retry)
                    web.Navigate(origin + "login");
            };
            web.Navigate(origin + "login");
        } catch (Exception ex) {
            MessageBox.Show("请确认已安装 Microsoft Edge WebView2 Runtime。\n" + ex.Message, Text);
            Close();
        }
    }
}
