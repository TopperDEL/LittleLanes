using System;
using MagicCARpet.Components;
using MagicCARpet.Helper;
using StereoKit;

namespace MagicCARpet;

internal static class Program
{
    internal static void Main(string[] args)
    {
        var passthrough = new PassthroughFBExt();
        SK.AddStepper(passthrough);
        bool desktop = OperatingSystem.IsMacOS() || Array.Exists(args, arg => arg == "--desktop");
        var settings = new SKSettings
        {
            appName = "MagicCARpet",
            assetsFolder = OperatingSystem.IsAndroid() ? "Assets" : System.IO.Path.Combine(AppContext.BaseDirectory, "Assets"),
            mode = desktop ? AppMode.Window : AppMode.XR,
            origin = OriginMode.Floor,
            flatscreenWidth = 1056,
            flatscreenHeight = 660
        };
        if (!SK.Initialize(settings)) return;

        var game = new CarpetGame(passthrough, Array.Exists(args, arg => arg == "--demo"));
        SK.Run(() =>
        {
#if !ANDROID
            if (OperatingSystem.IsMacOS()) MacDrawable.Resize();
#endif
            game.Step();
        });
    }
}
