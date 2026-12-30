/* The bridge between Pdf.java and PDFium. It runs in a process without any rights (DrawService), one for every file. */
#include <jni.h>
#include <stdlib.h>
#include <fpdfview.h>
#include <fpdf_ext.h>
#include <fpdf_formfill.h>

typedef struct {
    void *file; /* PDFium reads from it until the end */
    FPDF_DOCUMENT doc;
    FPDF_FORMFILLINFO info;
    FPDF_FORMHANDLE form;
    FPDF_PAGE page; /* number `at`, open between the strips of a page */
    int at;
} Doc;

#define NAME(f) JNICALL Java_in_wefik_wedesk_printer_Pdf_##f

static void leave(Doc *d) {
    if (!d->page) return;
    if (d->form) FORM_OnBeforeClosePage(d->page, d->form);
    FPDF_ClosePage(d->page);
    d->page = NULL;
}

static FPDF_PAGE enter(Doc *d, int index) {
    if (d->page && d->at == index) return d->page;
    leave(d);
    d->page = FPDF_LoadPage(d->doc, index);
    d->at = index;
    if (d->page && d->form) FORM_OnAfterLoadPage(d->page, d->form);
    return d->page;
}

/* The document, or minus PDFium's error number. */
JNIEXPORT jlong NAME(open0)(JNIEnv *env, jclass c, jbyteArray file) {
    (void)c;
    static int started;
    if (!started++) FPDF_InitLibrary();
    jsize length = (*env)->GetArrayLength(env, file);
    Doc *d = calloc(1, sizeof *d);
    if (!d || !(d->file = malloc(length ? length : 1))) { free(d); return -1; }
    (*env)->GetByteArrayRegion(env, file, 0, length, d->file);
    d->doc = FPDF_LoadMemDocument64(d->file, length, NULL);
    if (!d->doc) {
        jlong why = -(jlong)FPDF_GetLastError();
        free(d->file);
        free(d);
        return why ? why : -1;
    }
    /* What somebody typed into a form is only drawn together with this. All of its functions may be missing. */
    d->info.version = 1;
    d->form = FPDFDOC_InitFormFillEnvironment(d->doc, &d->info);
    if (d->form) FPDF_SetFormFieldHighlightAlpha(d->form, 0);
    return (jlong)(intptr_t)d;
}

JNIEXPORT jint NAME(pages)(JNIEnv *env, jclass c, jlong doc) {
    (void)env, (void)c;
    return FPDF_GetPageCount(((Doc *)(intptr_t)doc)->doc);
}

/* In points, with the page's own rotation. -1 when it cannot be opened. */
JNIEXPORT jfloat NAME(size)(JNIEnv *env, jclass c, jlong doc, jint index, jboolean height) {
    (void)env, (void)c;
    FPDF_PAGE page = enter((Doc *)(intptr_t)doc, index);
    return !page ? -1 : height ? FPDF_GetPageHeightF(page) : FPDF_GetPageWidthF(page);
}

JNIEXPORT jboolean NAME(scaled)(JNIEnv *env, jclass c, jlong doc) {
    (void)env, (void)c;
    return FPDF_VIEWERREF_GetPrintScaling(((Doc *)(intptr_t)doc)->doc) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean NAME(draw)(JNIEnv *env, jclass c, jlong doc, jint index, jbyteArray out, jint width, jint first, jint rows,
                              jint x, jint y, jint sizeX, jint sizeY, jint turn, jboolean color, jboolean smooth) {
    (void)c;
    Doc *d = (Doc *)(intptr_t)doc;
    int size = color ? 3 : 1;
    if (width < 1 || rows < 1 || (jlong)width * rows * size > (*env)->GetArrayLength(env, out)) return JNI_FALSE;
    FPDF_PAGE page = enter(d, index);
    FPDF_BITMAP bitmap = page ? FPDFBitmap_CreateEx(width, rows, FPDFBitmap_BGRx, NULL, 0) : NULL;
    if (!bitmap) return JNI_FALSE;
    int flags = FPDF_ANNOT | FPDF_PRINTING | (smooth ? 0 : FPDF_RENDER_NO_SMOOTHTEXT | FPDF_RENDER_NO_SMOOTHPATH);
    FPDFBitmap_FillRect(bitmap, 0, 0, width, rows, 0xFFFFFFFF);
    FPDF_RenderPageBitmap(bitmap, page, x, y - first, sizeX, sizeY, turn, flags);
    if (d->form) FPDF_FFLDraw(d->form, bitmap, page, x, y - first, sizeX, sizeY, turn, flags);

    const unsigned char *from = FPDFBitmap_GetBuffer(bitmap);
    int stride = FPDFBitmap_GetStride(bitmap);
    unsigned char *to = (*env)->GetPrimitiveArrayCritical(env, out, NULL);
    if (to) {
        unsigned char *at = to;
        for (int row = 0; row < rows; row++) {
            const unsigned char *dot = from + (size_t)row * stride; /* blue, green, red */
            for (const unsigned char *end = dot + (size_t)width * 4; dot < end; dot += 4) {
                if (color) {
                    *at++ = dot[2];
                    *at++ = dot[1];
                    *at++ = dot[0];
                } else *at++ = (unsigned char)((299 * dot[2] + 587 * dot[1] + 114 * dot[0] + 500) / 1000);
            }
        }
        (*env)->ReleasePrimitiveArrayCritical(env, out, to, 0);
    }
    FPDFBitmap_Destroy(bitmap);
    return to ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void NAME(close)(JNIEnv *env, jclass c, jlong doc) {
    (void)env, (void)c;
    Doc *d = (Doc *)(intptr_t)doc;
    leave(d);
    if (d->form) FPDFDOC_ExitFormFillEnvironment(d->form);
    FPDF_CloseDocument(d->doc);
    free(d->file);
    free(d);
}
