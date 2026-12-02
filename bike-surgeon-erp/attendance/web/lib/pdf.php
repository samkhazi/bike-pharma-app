<?php
/**
 * A small PDF writer for the incentive reports (Sam 2 Dec 8:55 IST: the month as a PDF). A4 pages, Helvetica and
 * Helvetica-Bold (built into every PDF reader, nothing to embed), text, boxes and lines; no library. Text goes out in the
 * Windows-1252 letters of those fonts: ₹ is written "Rs" (Helvetica has no rupee sign), a letter they lack becomes "?".
 * Positions are in points from the top left of the page; $y is the next free line.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }

final class BsPdf {
    public const W = 595.28, H = 841.89;
    // Helvetica / Helvetica-Bold widths of the letters 32..255 (Windows-1252), 1/1000 of the size
    private const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
    private const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

    public float $x0 = 36.0, $x1 = 559.28, $top = 44.0, $bottom = 50.0;
    public float $y = 44.0;
    /** @var callable|null called with ($pdf) right after a new page is added (its small header) */
    public $onPage = null;
    private array $pages = [];
    private string $title;
    private string $foot;

    public function __construct(string $title, string $foot) { $this->title = $title; $this->foot = $foot; $this->pages[] = ''; $this->y = $this->top; }

    /** A new page; the next line is at the top margin (after the page's own header, if any). */
    public function add(): void {
        $this->pages[] = '';
        $this->y = $this->top;
        if (is_callable($this->onPage)) ($this->onPage)($this);
    }
    /** Room for $h more points on this page, else a new page. */
    public function need(float $h): void { if ($this->y + $h > self::H - $this->bottom) $this->add(); }
    public function room(): float { return self::H - $this->bottom - $this->y; }

    /** UTF-8 → the letters of the PDF fonts. */
    public static function enc(string $s): string {
        $s = preg_replace('/₹\s*/u', 'Rs ', $s) ?? $s;
        $s = strtr($s, ['−' => '-', '→' => '->', '←' => '<-', '≥' => '>=', '≤' => '<=', '✓' => 'v', "\u{2009}" => ' ', "\u{00A0}" => ' ', "\u{202F}" => ' ']);
        $o = @mb_convert_encoding($s, 'Windows-1252', 'UTF-8');
        return is_string($o) ? $o : preg_replace('/[^\x20-\x7E]/', '?', $s);
    }
    public function width(string $enc, float $size, bool $bold = false): float {
        $w = 0; $t = $bold ? self::BOLD : self::REG;
        for ($i = 0, $n = strlen($enc); $i < $n; $i++) { $c = ord($enc[$i]); if ($c >= 32) $w += $t[$c - 32]; }
        return $w * $size / 1000;
    }
    private static function lit(string $enc): string {
        $o = '(';
        for ($i = 0, $n = strlen($enc); $i < $n; $i++) {
            $ch = $enc[$i]; $c = ord($ch);
            if ($ch === '(' || $ch === ')' || $ch === '\\') $o .= '\\' . $ch;
            elseif ($c < 32 || $c > 126) $o .= sprintf('\\%03o', $c);
            else $o .= $ch;
        }
        return $o . ')';
    }
    private static function n(float $v): string { $s = sprintf('%.2F', $v); return rtrim(rtrim($s, '0'), '.') ?: '0'; }
    private static function rgb(array $c): string { return self::n($c[0]) . ' ' . self::n($c[1]) . ' ' . self::n($c[2]); }
    private function put(string $ops): void { $this->pages[count($this->pages) - 1] .= $ops . "\n"; }

    /** One line of text (no wrapping): baseline at $y from the top; $align L, R (right edge $x + $w) or C. Cut with "…" to $w. */
    public function text(float $x, float $y, string $s, float $size = 9, bool $bold = false, array $rgb = [0, 0, 0], string $align = 'L', float $w = 0): void {
        $e = self::enc($s);
        if ($w > 0 && $this->width($e, $size, $bold) > $w) {
            while ($e !== '' && $this->width($e . "\x85", $size, $bold) > $w) $e = substr($e, 0, -1);
            $e = rtrim($e) . "\x85";
        }
        if ($e === '') return;
        $tw = $this->width($e, $size, $bold);
        if ($align === 'R') $x = $x + $w - $tw; elseif ($align === 'C') $x = $x + ($w - $tw) / 2;
        $this->put('BT /' . ($bold ? 'F2' : 'F1') . ' ' . self::n($size) . ' Tf ' . self::rgb($rgb) . ' rg 1 0 0 1 ' . self::n($x) . ' ' . self::n(self::H - $y) . ' Tm ' . self::lit($e) . ' Tj ET');
    }
    /** A box: top left ($x, $y), filled and / or outlined. */
    public function rect(float $x, float $y, float $w, float $h, ?array $fill, ?array $stroke = null, float $lw = 0.6): void {
        if ($w <= 0 || $h <= 0) return;
        $op = 'q ' . ($fill ? self::rgb($fill) . ' rg ' : '') . ($stroke ? self::rgb($stroke) . ' RG ' . self::n($lw) . ' w ' : '')
            . self::n($x) . ' ' . self::n(self::H - $y - $h) . ' ' . self::n($w) . ' ' . self::n($h) . ' re ' . ($fill && $stroke ? 'B' : ($fill ? 'f' : 'S')) . ' Q';
        $this->put($op);
    }
    public function line(float $x1, float $y1, float $x2, float $y2, array $rgb = [0.85, 0.85, 0.85], float $lw = 0.6, bool $dash = false): void {
        $this->put('q ' . self::rgb($rgb) . ' RG ' . self::n($lw) . ' w ' . ($dash ? '[2 2] 0 d ' : '') . self::n($x1) . ' ' . self::n(self::H - $y1) . ' m ' . self::n($x2) . ' ' . self::n(self::H - $y2) . ' l S Q');
    }
    /** $s cut into lines of at most $w points (words kept whole when they fit). Returns UTF-8 lines. */
    public function wrap(string $s, float $w, float $size, bool $bold = false): array {
        $out = [];
        foreach (preg_split('/\R/u', trim($s)) ?: [] as $para) {
            $line = '';
            foreach (preg_split('/\s+/u', trim($para)) ?: [] as $word) {
                if ($word === '') continue;
                $try = $line === '' ? $word : $line . ' ' . $word;
                if ($this->width(self::enc($try), $size, $bold) <= $w) { $line = $try; continue; }
                if ($line !== '') $out[] = $line;
                $line = $word;
                while ($this->width(self::enc($line), $size, $bold) > $w && mb_strlen($line) > 1) {   // a word longer than the line
                    $cut = mb_strlen($line);
                    while ($cut > 1 && $this->width(self::enc(mb_substr($line, 0, $cut)), $size, $bold) > $w) $cut--;
                    $out[] = mb_substr($line, 0, $cut); $line = mb_substr($line, $cut);
                }
            }
            if ($line !== '') $out[] = $line;
        }
        return $out;
    }
    /** A wrapped paragraph from $this->y, going on to the next page when needed. */
    public function para(string $s, float $x, float $w, float $size = 9, bool $bold = false, array $rgb = [0, 0, 0], float $lh = 0): void {
        $lh = $lh > 0 ? $lh : $size * 1.3;
        foreach ($this->wrap($s, $w, $size, $bold) as $l) { $this->need($lh); $this->text($x, $this->y + $size, $l, $size, $bold, $rgb); $this->y += $lh; }
    }

    /** The file: every page gets its footer (the report name and "Page n of m"). */
    public function out(): string {
        $n = count($this->pages); $z = function_exists('gzcompress');
        $objs = [1 => '<< /Type /Catalog /Pages 2 0 R >>',
            3 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
            4 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
            5 => '<< /Title ' . self::lit(self::enc($this->title)) . ' /Producer (Bike Surgeon attendance) /CreationDate (D:' . date('YmdHis', now_ts()) . str_replace(':', "'", date('P', now_ts())) . "') >>"];
        $kids = [];
        foreach ($this->pages as $i => $c) {
            $data = $c . $this->footOps($i + 1, $n);
            if ($z) $data = gzcompress($data, 6);
            $pid = 6 + 2 * $i; $cid = $pid + 1; $kids[] = $pid . ' 0 R';
            $objs[$pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' . $cid . ' 0 R >>';
            $objs[$cid] = '<< /Length ' . strlen($data) . ($z ? ' /Filter /FlateDecode' : '') . " >>\nstream\n" . $data . "\nendstream";
        }
        $objs[2] = '<< /Type /Pages /Kids [' . implode(' ', $kids) . '] /Count ' . $n . ' >>';
        ksort($objs);
        $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"; $off = [];
        foreach ($objs as $id => $b) { $off[$id] = strlen($pdf); $pdf .= $id . " 0 obj\n" . $b . "\nendobj\n"; }
        $xref = strlen($pdf); $size = max(array_keys($objs)) + 1;
        $pdf .= "xref\n0 " . $size . "\n0000000000 65535 f \n";
        for ($i = 1; $i < $size; $i++) $pdf .= sprintf("%010d 00000 n \n", $off[$i]);
        return $pdf . "trailer\n<< /Size " . $size . " /Root 1 0 R /Info 5 0 R >>\nstartxref\n" . $xref . "\n%%EOF\n";
    }
    private function footOps(int $no, int $of): string {
        $y = self::H - 30;
        $grey = [0.45, 0.45, 0.45];
        $l = self::enc($this->foot); $r = self::enc('Page ' . $no . ' of ' . $of);
        return 'q 0.88 0.88 0.88 RG 0.6 w ' . self::n($this->x0) . ' ' . self::n(self::H - $y + 10) . ' m ' . self::n($this->x1) . ' ' . self::n(self::H - $y + 10) . " l S Q\n"
            . 'BT /F1 7.5 Tf ' . self::rgb($grey) . ' rg 1 0 0 1 ' . self::n($this->x0) . ' ' . self::n(self::H - $y) . ' Tm ' . self::lit($l) . " Tj ET\n"
            . 'BT /F1 7.5 Tf ' . self::rgb($grey) . ' rg 1 0 0 1 ' . self::n($this->x1 - $this->width($r, 7.5)) . ' ' . self::n(self::H - $y) . ' Tm ' . self::lit($r) . " Tj ET\n";
    }
}
