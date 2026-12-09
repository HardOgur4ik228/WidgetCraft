using System.Windows;

namespace WidgetCraft.Setup;

public partial class App : Application
{
    private Mutex? instance;

    protected override void OnStartup(StartupEventArgs e)
    {
        instance = new Mutex(true, @"Local\WidgetCraftStandaloneSetup", out bool firstInstance);
        if (!firstInstance)
        {
            Shutdown(1);
            return;
        }
        base.OnStartup(e);
    }

    protected override void OnExit(ExitEventArgs e)
    {
        instance?.Dispose();
        base.OnExit(e);
    }
}
