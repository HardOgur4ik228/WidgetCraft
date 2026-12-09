using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using Microsoft.Win32;

namespace WidgetCraft.Setup;

internal static class Installation
{
    // The existing Windows registration uses electron-builder's stable UUID for com.lihfolk.widgetcraft.
    private const string RegistryKey = @"Software\82b54024-8879-5617-9111-1e4d936c890b";
    internal const string AppName = "WidgetCraft.exe";

    internal static string Localized(string russian, string english) =>
        CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ru" ? russian : english;

    internal static string? ReadLocation(RegistryHive hive = RegistryHive.CurrentUser)
    {
        using var root = RegistryKeyHandle(hive);
        using var key = root.OpenSubKey(RegistryKey);
        return key?.GetValue("InstallLocation") is string path && File.Exists(Path.Combine(path, AppName))
            ? Path.TrimEndingDirectorySeparator(path) : null;
    }

    private static RegistryKey RegistryKeyHandle(RegistryHive hive) =>
        Microsoft.Win32.RegistryKey.OpenBaseKey(hive, RegistryView.Registry64);

    internal static string DefaultLocation =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "WidgetCraft");

    internal static string DesktopShortcut =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "WidgetCraft.lnk");

    internal static string Validate(string input)
    {
        if (ReadLocation(RegistryHive.LocalMachine) is not null)
            throw new InvalidOperationException(Localized(
                "На компьютере уже есть установка для всех пользователей. Удалите её через параметры Windows перед установкой для своей учётной записи.",
                "An all-users installation already exists. Uninstall it in Windows Settings before installing for your account."));

        string path = input.Trim();
        if (path.Length < 4 || path[1] != ':' || path[2] != '\\' || !Path.IsPathFullyQualified(path) ||
            path[3..].Split('\\').Any(segment => segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0))
            throw InvalidFolder();

        path = Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));
        string root = Path.GetPathRoot(path)!;
        if (path.Equals(root, StringComparison.OrdinalIgnoreCase) ||
            new DriveInfo(root).DriveType is not (DriveType.Fixed or DriveType.Removable))
            throw InvalidFolder();

        for (DirectoryInfo? directory = new(path); directory is not null; directory = directory.Parent)
        {
            if (File.Exists(directory.FullName) || (directory.Exists && directory.Attributes.HasFlag(FileAttributes.ReparsePoint)))
                throw InvalidFolder();
        }

        string? existing = ReadLocation();
        if (existing is not null && !string.Equals(path, existing, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException(Localized("Для обновления выберите текущую папку WidgetCraft.",
                "Choose the current WidgetCraft folder to update the existing installation."));
        if (existing is null && Directory.Exists(path) && Directory.EnumerateFileSystemEntries(path).Any())
            throw new InvalidOperationException(Localized("Выберите новую или пустую папку.", "Choose a new or empty folder."));
        return path;
    }

    private static InvalidOperationException InvalidFolder() => new(Localized(
        "Выберите папку на локальном диске и укажите полный путь, например C:\\Apps\\WidgetCraft.",
        "Choose a folder on a local disk and enter its full path, such as C:\\Apps\\WidgetCraft."));

    internal static async Task InstallAsync(string destination, bool desktopShortcut, Action beginInstalling)
    {
        using var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("WidgetCraft.Setup.Payload")
            ?? throw new InvalidOperationException(Localized("В этом файле отсутствует пакет приложения.", "The application package is missing from this file."));
        var staging = Directory.CreateTempSubdirectory("widgetcraft-setup-");
        string package = Path.Combine(staging.FullName, "WidgetCraft.Package.exe");
        try
        {
            await using (var output = new FileStream(package, FileMode.CreateNew, FileAccess.Write, FileShare.None, 128 * 1024, useAsync: true))
                await payload.CopyToAsync(output, 128 * 1024);

            // NSIS requires the unquoted /D= path as the final command-line argument, even with spaces.
            destination = Validate(destination);
            string shortcutOption = desktopShortcut ? "" : " --no-desktop-shortcut";
            beginInstalling();
            using var installer = Process.Start(new ProcessStartInfo(package)
            {
                Arguments = $"/S /currentuser{shortcutOption} /D={destination}",
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                WorkingDirectory = staging.FullName
            }) ?? throw new InvalidOperationException(Localized("Не удалось запустить пакет установки.", "Could not start the installation package."));
            await installer.WaitForExitAsync();

            if (installer.ExitCode == 32)
                throw new InvalidOperationException(Localized("Закройте WidgetCraft из папки установки и повторите попытку.",
                    "Close WidgetCraft running from the installation folder and try again."));
            if (installer.ExitCode != 0 || !string.Equals(ReadLocation(), destination, StringComparison.OrdinalIgnoreCase) ||
                !File.Exists(Path.Combine(destination, "Uninstall WidgetCraft.exe")))
                throw new InvalidOperationException(Localized($"Установка не завершена. Проверьте доступ к папке и свободное место. Код: {installer.ExitCode}.",
                    $"Installation did not complete. Check folder permissions and available space. Code: {installer.ExitCode}."));
        }
        finally
        {
            try
            {
                File.Delete(package);
                staging.Delete();
            }
            catch (IOException) { /* A background scan can temporarily hold the staged file. */ }
            catch (UnauthorizedAccessException) { }
        }
    }
}
