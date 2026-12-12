"""SAI ABS body parts: the bike maker, model, variant and colour of a part, read from its 'Fit For ...' text (update 28m, Sam 12 Dec
"fiber parts ko search karne ka tareeka alag hi karna he": Body parts in Find Part = bike > part > variant / colour, with photos).
bike_of(text) -> (maker, model, variant, colour); '' where it cannot tell. The catalogue's own spellings are read too."""
import re

# first match wins: the narrower name before the wider one (Super Splendor before Splendor)
M = [
 # Hero
 ('Hero', 'Super Splendor', r'SUPER ?SPL(ENDOR|ENDER)?\b'), ('Hero', 'Splendor Plus', r'SPL(ENDOR|ENDER)? ?(\+|PLUS)'), ('Hero', 'Splendor Pro', r'SPL(ENDOR|ENDER)? ?PRO\b'),
 ('Hero', 'Splendor NXG', r'SPLENDOR ?NXG|\bNXG\b'), ('Hero', 'Splendor iSmart', r'SPL(ENDOR)? ?I ?-? ?SMART|\bI ?SMART\b|\bSPL I\b'),
 ('Hero', 'Splendor', r'SPL(ENDOR|ENDER)\b'), ('Hero', 'Passion XPro', r'PASSION ?X ?-? ?PRO|XPRO'), ('Hero', 'Passion Pro', r'PASSION ?PRO'),
 ('Hero', 'Passion Plus', r'PASSION ?PLUS'), ('Hero', 'Passion', r'PASSION'), ('Hero', 'HF Deluxe', r'\bHF ?[-/]? ?(DELUXE|DLX|DELUX)'), ('Hero', 'HF Dawn', r'\bHF ?DAWN'),
 ('Hero', 'HF 100', r'\bHF ?-? ?100'), ('Hero', 'CD Deluxe', r'\bCD ?[-/]? ?(DLX|DELUXE|DELUX)'), ('Hero', 'CD Dawn', r'\bCD ?DAWN'), ('Hero', 'Glamour', r'GLAMOU?R'),
 ('Hero', 'Karizma', r'KARIZMA|KARZAMA'), ('Hero', 'Hunk', r'\bHUNK'), ('Hero', 'Achiever', r'ACHIEVER|ACHIVER'), ('Hero', 'Ambition', r'AMBITION'),
 ('Hero', 'CBZ Xtreme', r'CBZ ?X-?TREME'), ('Hero', 'CBZ', r'\bCBZ'), ('Hero', 'Xtreme', r'X-?TREME'), ('Hero', 'Ignitor', r'IGNITOR'),
 ('Hero', 'Maestro Edge', r'MAESTRO ?EDGE'), ('Hero', 'Maestro', r'MAESTRO'), ('Hero', 'Pleasure Plus', r'PLEASURE ?(PLUS|\+)'), ('Hero', 'Pleasure', r'PLEASURE'),
 ('Hero', 'Duet', r'\bDUET'), ('Hero', 'Destini 125', r'DESTINI'), ('Hero', 'Xpulse', r'X ?PULSE'),
 # Honda
 ('Honda', 'Activa 6G', r'ACTIVA ?6 ?G'), ('Honda', 'Activa 5G', r'ACTIVA ?5 ?G'), ('Honda', 'Activa 4G', r'ACTIVA ?4 ?G'), ('Honda', 'Activa 3G', r'ACTIVA ?3 ?G'),
 ('Honda', 'Activa 125', r'ACTIVA ?125'), ('Honda', 'Activa i', r'ACTIVA ?I\b'), ('Honda', 'Activa', r'ACTIVA'), ('Honda', 'Dio 125', r'\bDIO ?125'), ('Honda', 'Dio', r'\bDIO\b'),
 ('Honda', 'SP 125', r'\bSP ?125'), ('Honda', 'Shine SP', r'SHINE ?SP\b|\bSP ?SHINE'), ('Honda', 'Shine 100', r'SHINE ?100'), ('Honda', 'Shine', r'SHINE'),
 ('Honda', 'Unicorn', r'UNICORN|UNICON'), ('Honda', 'Dream Yuga', r'DREAM ?YUGA|\bYUGA'), ('Honda', 'Dream Neo', r'DREAM ?NEO|\bNEO\b'), ('Honda', 'CD 110 Dream', r'\bCD ?-? ?110'), ('Honda', 'Dream', r'\bDREAM\b'),
 ('Honda', 'Livo', r'\bLIVO'), ('Honda', 'Stunner', r'STUNNER'), ('Honda', 'Twister', r'TWISTER'), ('Honda', 'Trigger', r'TRIGGER'), ('Honda', 'Hornet', r'HORNET'),
 ('Honda', 'Grazia', r'GRAZIA'), ('Honda', 'Aviator', r'AVIATOR'),
 # Bajaj
 ('Bajaj', 'Pulsar NS', r'PULSAR ?(200|160|125)? ?NS|\bNS ?(160|200)'), ('Bajaj', 'Pulsar 220', r'PULSAR ?220'), ('Bajaj', 'Pulsar 200', r'PULSAR ?200'),
 ('Bajaj', 'Pulsar 180', r'PULSAR ?180'), ('Bajaj', 'Pulsar 160', r'PULSAR ?160'), ('Bajaj', 'Pulsar 150', r'PULSAR ?150'), ('Bajaj', 'Pulsar 135', r'PULSAR ?135'),
 ('Bajaj', 'Pulsar 125', r'PULSAR ?125'), ('Bajaj', 'Pulsar', r'PULSAR|PULSER'), ('Bajaj', 'Platina', r'PLATINA'), ('Bajaj', 'Discover', r'DISCOVER'),
 ('Bajaj', 'CT 110', r'\bCT ?-? ?110'), ('Bajaj', 'CT 100', r'\bCT ?-? ?100'), ('Bajaj', 'XCD', r'\bXCD'), ('Bajaj', 'Avenger', r'AVENGER'), ('Bajaj', 'Boxer', r'BOXER'),
 ('Bajaj', 'Caliber', r'CALIBER'), ('Bajaj', 'V15', r'VIKRANT|\bV ?15'), ('Bajaj', 'KB4S Champion', r'KB ?4 ?S|CHAMPION'), ('Bajaj', 'Freedom 125', r'FREEDOM'),
 # TVS
 ('TVS', 'Apache', r'APACHE|APACHI|\bRTR\b'), ('TVS', 'Star City', r'STAR ?CITY|STR ?CTY'), ('TVS', 'Star Sport', r'STAR ?SPORT'), ('TVS', 'Victor', r'VICTOR'),
 ('TVS', 'Phoenix', r'PHOENIX'), ('TVS', 'Jupiter', r'JUPITER|JUPITOR'), ('TVS', 'Ntorq', r'N ?TORQ'), ('TVS', 'Scooty Pep', r'SCOOTY|\bPEP\b'), ('TVS', 'XL', r'\bXL\b'),
 ('TVS', 'Radeon', r'RADEON'), ('TVS', 'Centra', r'CENTRA\b'), ('TVS', 'Fiero', r'FIERO'), ('TVS', 'Wego', r'\bWEGO'), ('TVS', 'Max 100', r'\bMAX ?-? ?100|\bMAX ?-? ?(DLX|R)\b'),
 ('TVS', 'Samurai', r'SAMURAI'), ('TVS', 'Raider', r'RAIDER'), ('TVS', 'Star', r'\bSTAR\b'),
 # Yamaha
 ('Yamaha', 'R15', r'\bR ?15'), ('Yamaha', 'FZ', r'\bFZ'), ('Yamaha', 'Fascino', r'FASCINO'), ('Yamaha', 'Ray ZR', r'\bRAY\b|\bSZR\b|RAY ?Z'), ('Yamaha', 'Crux', r'\bCRUX'),
 ('Yamaha', 'Libero', r'LIBERO'), ('Yamaha', 'SZ', r'\bSZ\b'), ('Yamaha', 'YBR 125', r'\bYBR'), ('Yamaha', 'RX 100', r'\bRX ?-? ?100'), ('Yamaha', 'RX 135', r'\bRX ?-? ?135'), ('Yamaha', 'Saluto', r'SALUTO'),
 ('Yamaha', 'Gladiator', r'GLADI?ATOR|GLADITOR'), ('Yamaha', 'Fazer', r'FAZER'), ('Yamaha', 'YBX', r'\bYBX'),
 # Suzuki
 ('Suzuki', 'Access 125', r'ACC?E[CS]S'), ('Suzuki', 'Gixxer', r'GIXX?ER'), ('Suzuki', 'Hayate', r'HAYATE'), ('Suzuki', 'Burgman', r'BURGMAN'), ('Suzuki', 'Swish', r'SWISH'),
 # Mahindra
 ('Mahindra', 'Centuro', r'CENTURO'), ('Mahindra', 'Duro', r'\bDURO'), ('Mahindra', 'Gusto', r'GUSTO'),
]
MC = [(a, b, re.compile(x)) for a, b, x in M]
COL = r'BLACK|BLK|RED|BLUE|GREY|GRAY|SILVER|WHITE|GREEN|YELLOW|MAROON|MARRON|ORANGE|PURPLE|BROWN|GOLDEN|GOLD|NAVY|MATTE?|MAT|METALLIC|PEARL|SPORTS?|IVORY|WINE|COCKTAIL|TITANIUM|STARLIGHT|CREAM|TURQ\w*|SIENA|BEIGE|COPPER|BRONZE|PINK|VIOLET|CHERRY|CANDY|CHROME|DARK|LIGHT|NEON|ICE|MIDNIGHT|BURGUNDY|WT\b|PAINT|AXIS|IND\b|SATIN|MAGNUM|PALACE|ECO|FORCE|SPARKLING|RACING|REBEL|GLOSSY|DUAL|TWO ?TONE'
COLC = re.compile(r'\b(' + COL + r')\b')
sp = lambda s: re.sub(r'\s+', ' ', str(s or '')).strip()


def bike_of(fit, name=''):
    """(maker, model, variant, colour) of a part; the model is looked for in the bike text, else in the whole name"""
    t = sp(fit); m = None
    for mk, md, x in MC:
        m = x.search(t.upper())
        if m: rest = t[m.end():]; break
    else:
        for mk, md, x in MC:
            m = x.search(sp(name).upper())
            if m: rest = t; break
        else:
            return '', '', '', ''
    rest = re.sub(r'^[\s,/&-]+', '', rest)
    c = COLC.search(rest.upper())
    var, col = (sp(rest[:c.start()]), sp(rest[c.start():])) if c else (sp(rest), '')
    var = re.sub(r'^(CC|cc)\b', '', var).strip(' ,/-')
    return mk, md, var, col
