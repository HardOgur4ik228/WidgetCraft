using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using Microsoft.Win32;
using static WidgetCraft.Setup.Installation;

namespace WidgetCraft.Setup;

public partial class SetupWindow : Window
{
    private enum Page { Welcome, Options, Installing, Finish }
    private Page page;
    private string? installedPath;

    public SetupWindow()
    {
        InitializeComponent();
        MaxWidth = Math.Min(Width, SystemParameters.WorkArea.Width);
        MaxHeight = Math.Min(Height, SystemParameters.WorkArea.Height);
        ApplyLanguage();
        string? existing = ReadLocation();
        InstallFolder.Text = existing ?? DefaultLocation;
        DesktopShortcut.IsChecked = existing is null || File.Exists(Installation.DesktopShortcut);
        ShowPage(Page.Welcome, animate: false);
    }

    private void ApplyLanguage()
    {
        Title = Localized("Установка WidgetCraft", "WidgetCraft Setup");
        WindowLabel.Text = Localized("Установка", "Setup");
        AutomationProperties.SetName(MinimizeButton, Localized("Свернуть", "Minimize"));
        AutomationProperties.SetName(CloseButton, Localized("Закрыть", "Close"));
        StepWelcome.Text = Localized("Знакомство", "Welcome");
        StepOptions.Text = Localized("Параметры", "Options");
        StepFinish.Text = Localized("Готово", "Finish");
        WelcomeTitle.Text = Localized("Настройте\nWidgetCraft", "Set up\nWidgetCraft");
        WelcomeCopy.Text = Localized("Пишите JavaScript и проверяйте виджеты Scriptable на Windows. Редактор и предпросмотр работают локально.",
            "Write JavaScript and test Scriptable widgets on Windows. The editor and preview run locally.");
        OfflineCopy.Text = Localized("Установка без подключения к интернету", "Installs without an internet connection");
        OptionsTitle.Text = Localized("Параметры установки", "Installation options");
        FolderLabel.Text = Localized("Папка приложения", "Application folder");
        BrowseButton.Content = Localized("_Обзор…", "_Browse…");
        DesktopShortcut.Content = Localized("Ярлык на рабочем столе", "Create a desktop shortcut");
        PathNote.Text = Localized("Для текущей учётной записи Windows", "For your current Windows account");
        InstallingTitle.Text = Localized("Установка\nWidgetCraft", "Installing\nWidgetCraft");
        FinishTitle.Text = Localized("WidgetCraft\nустановлен", "WidgetCraft\nis installed");
        FinishCopy.Text = Localized("Откройте редактор или найдите WidgetCraft в меню «Пуск».",
            "Open the editor now or find WidgetCraft in the Start menu.");
        BackAction.Content = Localized("_Назад", "_Back");
        NextAction.Content = Localized("_Далее  →", "_Continue  →");
        InstallAction.Content = Localized("_Установить  →", "_Install  →");
        DoneAction.Content = Localized("_Закрыть", "_Close");
        OpenAction.Content = Localized("_Открыть WidgetCraft  ↗", "_Open WidgetCraft  ↗");
        BuildLabel.Text = $"Windows x64  ·  {Assembly.GetExecutingAssembly().GetName().Version!.ToString(3)}";
    }

    private void ShowPage(Page next, bool animate = true)
    {
        page = next;
        WelcomePage.Visibility = WelcomeNote.Visibility = Visible(next == Page.Welcome);
        OptionsPage.Visibility = Visible(next == Page.Options);
        InstallingPage.Visibility = Visible(next == Page.Installing);
        FinishPage.Visibility = Visible(next == Page.Finish);
        CloseButton.IsEnabled = next != Page.Installing;
        BackAction.Visibility = InstallAction.Visibility = Visible(next == Page.Options);
        NextAction.Visibility = Visible(next == Page.Welcome);
        DoneAction.Visibility = OpenAction.Visibility = Visible(next == Page.Finish);
        NextAction.IsDefault = next == Page.Welcome;
        InstallAction.IsDefault = next == Page.Options;
        OpenAction.IsDefault = next == Page.Finish;
        HighlightStep(StepWelcome, Page.Welcome);
        HighlightStep(StepOptions, next == Page.Installing ? Page.Installing : Page.Options);
        HighlightStep(StepFinish, Page.Finish);

        if (animate && SystemParameters.ClientAreaAnimation)
        {
            var content = next switch
            {
                Page.Options => OptionsPage,
                Page.Installing => InstallingPage,
                Page.Finish => FinishPage,
                _ => WelcomePage
            };
            content.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(160)));
        }

        if (next == Page.Options) InstallFolder.Focus();
        if (next == Page.Finish) OpenAction.Focus();
    }

    private void HighlightStep(TextBlock label, Page step)
    {
        label.Foreground = (Brush)FindResource(page == step ? "Accent" : "Subtle");
        label.FontWeight = page == step ? FontWeights.SemiBold : FontWeights.Normal;
    }

    private static Visibility Visible(bool show) => show ? Visibility.Visible : Visibility.Collapsed;

    private void NextClick(object sender, RoutedEventArgs e) => ShowPage(Page.Options);
    private void BackClick(object sender, RoutedEventArgs e) => ShowPage(Page.Welcome);
    private void CloseClick(object sender, RoutedEventArgs e) => Close();
    private void MinimizeClick(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

    private void FolderChanged(object sender, TextChangedEventArgs e)
    {
        if (SetupError is not null) SetupError.Visibility = Visibility.Collapsed;
    }

    private void BrowseClick(object sender, RoutedEventArgs e)
    {
        var dialog = new OpenFolderDialog { Title = Localized("Папка для WidgetCraft", "Choose a folder for WidgetCraft") };
        if (Directory.Exists(InstallFolder.Text)) dialog.InitialDirectory = InstallFolder.Text;
        if (dialog.ShowDialog(this) != true) return;
        string picked = Path.TrimEndingDirectorySeparator(dialog.FolderName);
        InstallFolder.Text = string.Equals(Path.GetFileName(picked), "WidgetCraft", StringComparison.OrdinalIgnoreCase)
            ? picked : Path.Combine(picked, "WidgetCraft");
    }

    private async void InstallClick(object sender, RoutedEventArgs e)
    {
        SetupError.Visibility = Visibility.Collapsed;
        try
        {
            string path = Validate(InstallFolder.Text);
            InstallStatus.Text = Localized("Подготавливаем файлы приложения…", "Preparing the application files…");
            ShowPage(Page.Installing);
            await InstallAsync(path, DesktopShortcut.IsChecked == true, () =>
                InstallStatus.Text = Localized("Копируем файлы и добавляем WidgetCraft в меню «Пуск»…",
                    "Copying files and adding WidgetCraft to the Start menu…"));
            installedPath = path;
            ShowPage(Page.Finish);
        }
        catch (Exception error) when (error is InvalidOperationException or IOException or UnauthorizedAccessException or ArgumentException or Win32Exception)
        {
            ShowPage(Page.Options);
            SetupError.Text = error is InvalidOperationException ? error.Message : Localized(
                "Не удалось записать файлы. Проверьте доступ к папке установки и свободное место.",
                "Could not write the files. Check folder permissions and available space.");
            SetupError.Visibility = Visibility.Visible;
        }
    }

    private void OpenClick(object sender, RoutedEventArgs e)
    {
        if (installedPath is null) return;
        try
        {
            using var app = Process.Start(new ProcessStartInfo(Path.Combine(installedPath, AppName))
            {
                UseShellExecute = true,
                WorkingDirectory = installedPath
            });
            Close();
        }
        catch (Win32Exception)
        {
            LaunchError.Text = Localized("Не удалось открыть приложение. Запустите WidgetCraft из меню «Пуск».",
                "Could not open the editor. Try launching WidgetCraft from the Start menu.");
            LaunchError.Visibility = Visibility.Visible;
        }
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        base.OnClosing(e);
        if (page == Page.Installing) e.Cancel = true;
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        var handle = new WindowInteropHelper(this).Handle;
        int round = 2;
        _ = DwmSetWindowAttribute(handle, 33, ref round, sizeof(int));
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
