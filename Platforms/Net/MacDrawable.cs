using System;
using System.Runtime.InteropServices;
using StereoKit;

namespace MagicCARpet;

// On Retina displays StereoKit can create a Metal layer in points while its
// Vulkan swapchain requests pixels. Match the drawable to the backing size
// when the window opens, resizes or moves between screens.
internal static class MacDrawable
{
    private const string ObjC = "/usr/lib/libobjc.A.dylib";
    private static (int Width, int Height) lastSize;

    public static void Resize()
    {
        if (AppWindow.Main is not { } window) return;
        var size = (window.Width, window.Height);
        if (size == lastSize || size.Width <= 0 || size.Height <= 0) return;

        var app = Get(objc_getClass("NSApplication"), "sharedApplication");
        var windows = Get(app, "windows");
        int count = (int)Get(windows, "count");
        for (int i = 0; i < count; i++)
        {
            var native = Send(windows, sel_registerName("objectAtIndex:"), i);
            var layer = Get(Get(native, "contentView"), "layer");
            if (Send(layer, sel_registerName("isKindOfClass:"), objc_getClass("CAMetalLayer")) == 0) continue;
            var scale = GetScale(native, sel_registerName("backingScaleFactor"));
            SetScale(layer, sel_registerName("setContentsScale:"), scale);
            SetSize(layer, sel_registerName("setDrawableSize:"), new Size(size.Width, size.Height));
            lastSize = size;
            return;
        }
    }

    private static IntPtr Get(IntPtr obj, string property) => Read(obj, sel_registerName(property));

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct Size(double Width, double Height);

    [DllImport(ObjC)] private static extern IntPtr objc_getClass(string name);
    [DllImport(ObjC)] private static extern IntPtr sel_registerName(string name);
    [DllImport(ObjC, EntryPoint = "objc_msgSend")] private static extern IntPtr Read(IntPtr obj, IntPtr selector);
    [DllImport(ObjC, EntryPoint = "objc_msgSend")] private static extern IntPtr Send(IntPtr obj, IntPtr selector, IntPtr value);
    [DllImport(ObjC, EntryPoint = "objc_msgSend")] private static extern double GetScale(IntPtr obj, IntPtr selector);
    [DllImport(ObjC, EntryPoint = "objc_msgSend")] private static extern void SetScale(IntPtr obj, IntPtr selector, double value);
    [DllImport(ObjC, EntryPoint = "objc_msgSend")] private static extern void SetSize(IntPtr obj, IntPtr selector, Size value);
}
