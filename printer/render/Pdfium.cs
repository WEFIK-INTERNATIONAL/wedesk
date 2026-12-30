using System;
using System.Runtime.InteropServices;

/// <summary>The part of PDFium that is needed here. From its fpdfview.h, fpdf_formfill.h and fpdf_ext.h.</summary>
static class Pdfium
{
    public const uint FPDF_ERR_PASSWORD = 4;
    public const int FPDF_ANNOT = 0x01, FPDF_PRINTING = 0x800, FPDF_RENDER_NO_SMOOTHTEXT = 0x1000, FPDF_RENDER_NO_SMOOTHPATH = 0x4000;
    public const int FPDFBitmap_BGRx = 3;
    const string Dll = "pdfium.dll";

    [DllImport(Dll)] public static extern void FPDF_InitLibrary();
    [DllImport(Dll)] public static extern IntPtr FPDF_LoadMemDocument64(IntPtr data, UIntPtr size, [MarshalAs(UnmanagedType.LPStr)] string password);
    [DllImport(Dll)] public static extern uint FPDF_GetLastError();
    [DllImport(Dll)] public static extern int FPDF_GetPageCount(IntPtr document);
    [DllImport(Dll)] public static extern int FPDF_VIEWERREF_GetPrintScaling(IntPtr document);

    [DllImport(Dll)] public static extern IntPtr FPDF_LoadPage(IntPtr document, int index);
    /// <summary>In points, with the page's own rotation.</summary>
    [DllImport(Dll)] public static extern float FPDF_GetPageWidthF(IntPtr page);
    [DllImport(Dll)] public static extern float FPDF_GetPageHeightF(IntPtr page);
    [DllImport(Dll)] public static extern void FPDF_ClosePage(IntPtr page);

    [DllImport(Dll)] public static extern IntPtr FPDFBitmap_CreateEx(int width, int height, int format, IntPtr dots, int stride);
    [DllImport(Dll)] public static extern int FPDFBitmap_FillRect(IntPtr bitmap, int left, int top, int width, int height, uint color);
    [DllImport(Dll)] public static extern void FPDFBitmap_Destroy(IntPtr bitmap);
    [DllImport(Dll)] public static extern void FPDF_RenderPageBitmap(IntPtr bitmap, IntPtr page, int x, int y, int width, int height, int turn, int flags);

    [DllImport(Dll)] public static extern IntPtr FPDFDOC_InitFormFillEnvironment(IntPtr document, IntPtr info);
    [DllImport(Dll)] public static extern void FPDF_SetFormFieldHighlightAlpha(IntPtr form, byte alpha);
    [DllImport(Dll)] public static extern void FORM_OnAfterLoadPage(IntPtr page, IntPtr form);
    [DllImport(Dll)] public static extern void FORM_OnBeforeClosePage(IntPtr page, IntPtr form);
    [DllImport(Dll)] public static extern void FPDF_FFLDraw(IntPtr form, IntPtr bitmap, IntPtr page, int x, int y, int width, int height, int turn, int flags);
}
