import re
p='native/zint/qr.c'; s=open(p).read()
def r(a,b,n=1):
    global s
    assert s.count(a)>=1,a
    s=s.replace(a,b,n)
# NFC QR Barcode: FNC1 in zweiter Position (AIM Application Indicator), ISO/IEC 18004
r('static int qr_is_alpha(','int zint_qr_aim = -1; /* NFC QR Barcode: >= 0: FNC1 second position */\n\nstatic int qr_is_alpha(')
r('''            bp = bin_append_posn(5, 4, binary, bp); /* FNC1 */''','''            if (gs1 & 0x100) {
                bp = bin_append_posn(9, 4, binary, bp); /* FNC1 second position */
                bp = bin_append_posn(gs1 & 0xFF, 8, binary, bp); /* Application Indicator */
            } else {
                bp = bin_append_posn(5, 4, binary, bp); /* FNC1 */
            }''')
r('''            count += 4;
        } else {
            count += 3;''','''            count += (gs1 & 0x100) ? 12 : 4;
        } else {
            count += 3;''')
r('const int gs1 = ((symbol->input_mode & 0x07) == GS1_MODE);','const int gs1 = (symbol->input_mode & 0x07) == GS1_MODE ? 1 : zint_qr_aim >= 0 ? (0x100 | zint_qr_aim) : 0;')
r('if (gs1 && warn_number == 0) {','if (gs1 == 1 && warn_number == 0) {')
open(p,'w').write(s)
