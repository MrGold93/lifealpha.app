"""Write the free templates of templates.html: five Excel files and two PDF pages, in every language.

usage: python scripts/templates.py   (needs xlsxwriter and reportlab, and the DejaVu Sans font for the letters of all languages)
Every text is one line below: English | Slovenian | German | Spanish | French. The files hold no personal data, only an example or empty fields.
"""
import datetime
from pathlib import Path
import xlsxwriter
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
OUT = Path(__file__).resolve().parent.parent / "templates"
LANGUAGES = ("en", "sl", "de", "es", "fr")
TEXTS = """
168-hour week planner | Načrt tedna s 168 urami | Planer für die 168-Stunden-Woche | Plan de la semana de 168 horas | Planning de la semaine de 168 heures
Time audit | Pregled časa | Zeit-Audit | Auditoría del tiempo | Audit du temps
Personal development matrix | Načrt osebnega razvoja | Matrix für die persönliche Entwicklung | Matriz de desarrollo personal | Matrice de développement personnel
Weekly scorecard | Tedenski pregled | Wochenbilanz | Balance semanal | Bilan de la semaine
Goal tracker | Spremljanje ciljev | Ziel-Tracker | Seguimiento de objetivos | Suivi des objectifs
Work-life balance planner | Načrt ravnovesja dela in življenja | Work-Life-Balance-Planer | Plan de equilibrio entre vida y trabajo | Planning d’équilibre vie pro et vie perso
Energy and recovery tracker | Spremljanje energije in počitka | Energie- und Erholungs-Tracker | Seguimiento de energía y descanso | Suivi de l’énergie et du repos
Choose an activity in every half hour. The totals on the right count along. | V vsaki polurni termin izberi dejavnost. Seštevki na desni se računajo sproti. | Wähle in jeder halben Stunde eine Aktivität. Die Summen rechts zählen mit. | Elige una actividad en cada media hora. Los totales de la derecha se suman solos. | Choisis une activité pour chaque demi-heure. Les totaux à droite se calculent tout seuls.
Write your guess first. Then note the hours of each day for one week. | Najprej vpiši svojo oceno. Potem en teden zapisuj ure za vsak dan. | Trag zuerst deine Schätzung ein. Notiere dann eine Woche lang die Stunden jedes Tages. | Escribe primero tu estimación. Después anota las horas de cada día durante una semana. | Écris d’abord ton estimation. Note ensuite les heures de chaque jour pendant une semaine.
Rate each area from 1 to 10, now and where you want to be. Work on the biggest gap first. | Vsako področje oceni od 1 do 10: zdaj in kje želiš biti. Začni pri največji razliki. | Bewerte jeden Bereich von 1 bis 10: jetzt und wo du hinwillst. Beginne beim größten Abstand. | Valora cada área del 1 al 10: ahora y adónde quieres llegar. Empieza por la mayor diferencia. | Note chaque domaine de 1 à 10 : aujourd’hui et là où tu veux arriver. Commence par le plus grand écart.
Write what you reached each week. The last columns show how close you are. | Vsak teden vpiši, kaj je doseženo. Zadnja stolpca pokažeta, kako blizu si. | Trag jede Woche ein, was du erreicht hast. Die letzten Spalten zeigen, wie nah du dran bist. | Escribe lo que has logrado cada semana. Las últimas columnas muestran lo cerca que estás. | Écris chaque semaine ce que tu as atteint. Les dernières colonnes montrent où tu en es.
One line a day. After a few weeks, compare your energy after short and long nights. | Ena vrstica na dan. Po nekaj tednih primerjaj energijo po kratkih in dolgih nočeh. | Eine Zeile pro Tag. Vergleiche nach ein paar Wochen deine Energie nach kurzen und langen Nächten. | Una línea al día. Después de unas semanas, compara tu energía tras noches cortas y largas. | Une ligne par jour. Après quelques semaines, compare ton énergie après des nuits courtes et longues.
Tick what you did. Ten minutes on Sunday are enough. | Odkljukaj, kar je opravljeno. Deset minut v nedeljo je dovolj. | Hake ab, was du getan hast. Zehn Minuten am Sonntag genügen. | Marca lo que has hecho. Bastan diez minutos el domingo. | Coche ce que tu as fait. Dix minutes le dimanche suffisent.
Plan your own time first, then everything else around it. | Najprej načrtuj svoj čas, potem vse drugo okoli njega. | Plane zuerst deine eigene Zeit, dann alles andere drumherum. | Planifica primero tu propio tiempo y después todo lo demás. | Planifie d’abord ton temps à toi, puis tout le reste autour.
Mon Tue Wed Thu Fri Sat Sun | Pon Tor Sre Čet Pet Sob Ned | Mo Di Mi Do Fr Sa So | Lun Mar Mié Jue Vie Sáb Dom | Lun Mar Mer Jeu Ven Sam Dim
Time | Ura | Zeit | Hora | Heure
Sleep | Spanje | Schlaf | Sueño | Sommeil
Work | Delo | Arbeit | Trabajo | Travail
Way to work | Pot na delo | Arbeitsweg | Trayecto | Trajet
Household | Gospodinjstvo | Haushalt | Casa | Maison
Family and friends | Družina in prijatelji | Familie und Freunde | Familia y amigos | Famille et amis
Sport | Šport | Sport | Deporte | Sport
Learning | Učenje | Lernen | Aprendizaje | Apprentissage
Screens | Zasloni | Bildschirme | Pantallas | Écrans
Other | Drugo | Anderes | Otros | Autre
Activity | Dejavnost | Aktivität | Actividad | Activité
Hours | Ure | Stunden | Horas | Heures
Planned | Načrtovano | Geplant | Planificado | Prévu
Left of 168 | Ostane od 168 | Übrig von 168 | Quedan de 168 | Reste sur 168
Your guess | Tvoja ocena | Deine Schätzung | Tu estimación | Ton estimation
Counted | Prešteto | Gezählt | Contado | Compté
Difference | Razlika | Unterschied | Diferencia | Écart
Total | Skupaj | Summe | Total | Total
Area | Področje | Bereich | Área | Domaine
Health | Zdravje | Gesundheit | Salud | Santé
Money | Denar | Geld | Dinero | Argent
Rest | Počitek | Erholung | Descanso | Repos
Now | Zdaj | Jetzt | Ahora | Maintenant
Goal | Cilj | Ziel | Objetivo | Objectif
Why it matters | Zakaj je pomembno | Warum es wichtig ist | Por qué importa | Pourquoi c’est important
Next step | Naslednji korak | Nächster Schritt | Próximo paso | Prochaine étape
By when | Do kdaj | Bis wann | Para cuándo | Pour quand
Unit | Enota | Einheit | Unidad | Unité
A week | Na teden | Pro Woche | Por semana | Par semaine
Week | Teden | Woche | Semana | Semaine
Average | Povprečje | Durchschnitt | Media | Moyenne
Reached | Doseženo | Erreicht | Logrado | Atteint
Date | Datum | Datum | Fecha | Date
Sleep, hours | Spanje, ure | Schlaf, Stunden | Sueño, horas | Sommeil, heures
Energy, 1 to 5 | Energija, 1 do 5 | Energie, 1 bis 5 | Energía, 1 a 5 | Énergie, 1 à 5
Movement, minutes | Gibanje, minute | Bewegung, Minuten | Movimiento, minutos | Mouvement, minutes
Note | Opomba | Notiz | Nota | Note
Energy after 7 hours of sleep or more | Energija po 7 urah spanja ali več | Energie nach 7 Stunden Schlaf oder mehr | Energía tras 7 horas de sueño o más | Énergie après 7 heures de sommeil ou plus
Energy after less than 7 hours | Energija po manj kot 7 urah | Energie nach weniger als 7 Stunden | Energía tras menos de 7 horas | Énergie après moins de 7 heures
hours | ure | Stunden | horas | heures
Slept 7 hours or more | 7 ur spanja ali več | 7 Stunden Schlaf oder mehr | 7 horas de sueño o más | 7 heures de sommeil ou plus
Moved for 20 minutes | 20 minut gibanja | 20 Minuten bewegt | 20 minutos de movimiento | 20 minutes de mouvement
Most important task done | Najpomembnejša naloga opravljena | Wichtigste Aufgabe erledigt | Tarea más importante hecha | Tâche la plus importante faite
Time with family or friends | Čas z družino ali prijatelji | Zeit mit Familie oder Freunden | Tiempo con familia o amigos | Temps avec la famille ou des amis
Read or learned | Branje ali učenje | Gelesen oder gelernt | Leer o aprender | Lecture ou apprentissage
Phone away in the evening | Zvečer brez telefona | Abends ohne Handy | Sin móvil por la noche | Sans téléphone le soir
Ticks of 42 | Kljukice od 42 | Haken von 42 | Marcas de 42 | Coches sur 42
What went well? | Kaj je šlo dobro? | Was lief gut? | ¿Qué fue bien? | Qu’est-ce qui a bien marché ?
What did I learn? | Kaj je nova ugotovitev? | Was habe ich gelernt? | ¿Qué aprendí? | Qu’ai-je appris ?
One thing I change next week | Ena sprememba za naslednji teden | Eine Sache, die ich nächste Woche ändere | Una cosa que cambio la próxima semana | Une chose que je change la semaine prochaine
Morning | Dopoldne | Vormittag | Mañana | Matin
Afternoon | Popoldne | Nachmittag | Tarde | Après-midi
Evening | Zvečer | Abend | Noche | Soir
Fixed times this week | Stalni termini ta teden | Feste Zeiten diese Woche | Momentos fijos de esta semana | Moments fixes cette semaine
Day and time | Dan in ura | Tag und Uhrzeit | Día y hora | Jour et heure
Hours of my own: 168 minus sleep, work and duties | Moje ure: 168 minus spanje, delo in obveznosti | Meine eigenen Stunden: 168 minus Schlaf, Arbeit und Pflichten | Mis horas: 168 menos sueño, trabajo y tareas | Mes heures à moi : 168 moins sommeil, travail et tâches
LifeAlpha counts this for you: lifealpha.app | LifeAlpha to sešteva namesto tebe: lifealpha.app | LifeAlpha zählt das für dich: lifealpha.app | LifeAlpha lo cuenta por ti: lifealpha.app | LifeAlpha le compte pour toi : lifealpha.app
"""
WORDS = {row[0]: row for row in ([part.strip() for part in line.split("|")] for line in TEXTS.strip().splitlines())}
assert all(len(row) == 5 for row in WORDS.values())
COLOURS = {"Sleep": "#A9C8F2", "Work": "#9ADDBB", "Way to work": "#D5DCD7", "Household": "#96DADD", "Family and friends": "#F0CE98", "Sport": "#F6BDB1", "Learning": "#D6C3F0", "Screens": "#C3CEC5", "Other": "#E9E5AA"}
LINK = "https://lifealpha.app/?utm_source=template"

class Book:
    """One Excel file in the look of the site: a title, a line that says how to use it, and a quiet link at the end."""
    def __init__(self, file, title, hint, language, widths, wide=False):
        self.t = lambda text: WORDS[text][LANGUAGES.index(language)]
        self.book = xlsxwriter.Workbook(str(OUT / f"{file}-{language}.xlsx")); self.book.set_properties({"title": self.t(title), "author": "LifeAlpha", "created": datetime.datetime(2026, 12, 28)})
        self.sheet = self.book.add_worksheet(self.t(title)[:31]); base = {"font_name": "Arial", "font_size": 10, "font_color": "#172820", "valign": "vcenter"}
        self.f = lambda **k: self.book.add_format({**base, **k})
        self.head = self.f(bold=True, bg_color="#215C46", font_color="#FFFFFF", border=1, border_color="#DCE4DA", text_wrap=True); self.cell = self.f(border=1, border_color="#DCE4DA"); self.wrap = self.f(border=1, border_color="#DCE4DA", text_wrap=True)
        self.name = self.f(bold=True, border=1, border_color="#DCE4DA"); self.sum = self.f(bold=True, border=1, border_color="#DCE4DA", bg_color="#EEF5EE", num_format="0.0"); self.share = self.f(bold=True, border=1, border_color="#DCE4DA", num_format="0%")
        self.input = self.f(border=1, border_color="#DCE4DA", bg_color="#FBFCF8", num_format="0.0")
        s = self.sheet; s.hide_gridlines(2); s.set_row(0, 30); s.write(0, 0, self.t(title), self.f(font_name="Georgia", font_size=20)); s.write(1, 0, self.t(hint), self.f(font_color="#56675E"))
        for i, w in enumerate(widths): s.set_column(i, i, w)
        s.set_paper(9); s.fit_to_pages(1, 1); s.set_margins(.4, .4, .5, .5)
        if wide: s.set_landscape()
    def close(self, row):
        self.sheet.write_url(row, 0, LINK, self.f(font_size=9, font_color="#24664E", underline=1), self.t("LifeAlpha counts this for you: lifealpha.app")); self.book.close()

def planner(language):
    b = Book("168-hour-planner", "168-hour week planner", "Choose an activity in every half hour. The totals on the right count along.", language, [8] + [14] * 7 + [3, 22, 9]); s, t = b.sheet, b.t
    for i, name in enumerate([t("Time"), *t("Mon Tue Wed Thu Fri Sat Sun").split()]): s.write(3, i, name, b.head)
    for half in range(48):
        s.write(4 + half, 0, f"{half // 2:02}:{'30' if half % 2 else '00'}", b.name)
        for day in range(7): s.write(4 + half, 1 + day, t("Sleep") if half < 14 else "", b.cell)
    s.data_validation(4, 1, 51, 7, {"validate": "list", "source": "=$J$5:$J$13"}); s.freeze_panes(4, 1)
    s.write(3, 9, t("Activity"), b.head); s.write(3, 10, t("Hours"), b.head)
    for i, (name, colour) in enumerate(COLOURS.items()):
        s.write(4 + i, 9, t(name), b.f(bold=True, border=1, border_color="#DCE4DA", bg_color=colour)); s.write_formula(4 + i, 10, f"=COUNTIF($B$5:$H$52,J{5 + i})/2", b.sum, 49 if name == "Sleep" else 0)
        s.conditional_format(4, 1, 51, 7, {"type": "cell", "criteria": "==", "value": f"$J${5 + i}", "format": b.book.add_format({"bg_color": colour})})
    s.write(14, 9, t("Planned"), b.name); s.write_formula(14, 10, "=SUM(K5:K13)", b.sum, 49); s.write(15, 9, t("Left of 168"), b.name); s.write_formula(15, 10, "=168-K15", b.sum, 119); b.close(53)

def audit(language):
    b = Book("time-audit", "Time audit", "Write your guess first. Then note the hours of each day for one week.", language, [24, 13] + [8] * 7 + [11, 12], True); s, t = b.sheet, b.t
    for i, name in enumerate([t("Hours"), t("Your guess"), *t("Mon Tue Wed Thu Fri Sat Sun").split(), t("Counted"), t("Difference")]): s.write(3, i, name, b.head)
    for i, name in enumerate(COLOURS):
        r = 4 + i; s.write(r, 0, t(name), b.name)
        for c in range(1, 9): s.write_blank(r, c, None, b.input)
        s.write_formula(r, 9, f"=SUM(C{r + 1}:I{r + 1})", b.sum, 0); s.write_formula(r, 10, f"=J{r + 1}-B{r + 1}", b.sum, 0)
    s.write(13, 0, t("Total"), b.name)
    for c in range(1, 11): s.write_formula(13, c, f"=SUM({chr(65 + c)}5:{chr(65 + c)}13)", b.sum, 0)
    s.write(14, 0, t("Left of 168"), b.name); s.write_formula(14, 1, "=168-B14", b.sum, 168); s.write_formula(14, 9, "=168-J14", b.sum, 168)
    s.data_validation(4, 2, 12, 8, {"validate": "decimal", "criteria": "between", "minimum": 0, "maximum": 24}); s.conditional_format(4, 10, 12, 10, {"type": "data_bar", "bar_color": "#7FD3A0", "bar_negative_color": "#E7B357"})
    c = b.book.add_chart({"type": "bar"}); sheet = b.sheet.get_name()
    for column, name, colour in ((1, "Your guess", "#9FB0A6"), (9, "Counted", "#2F9A62")): c.add_series({"name": t(name), "categories": [sheet, 4, 0, 12, 0], "values": [sheet, 4, column, 12, column], "fill": {"color": colour}})
    c.set_y_axis({"reverse": True}); c.set_legend({"position": "bottom"}); c.set_size({"width": 860, "height": 340}); s.insert_chart(16, 0, c); b.close(35)

def matrix(language):
    b = Book("personal-development-matrix", "Personal development matrix", "Rate each area from 1 to 10, now and where you want to be. Work on the biggest gap first.", language, [22, 9, 9, 12, 34, 34, 13], True); s, t = b.sheet, b.t
    for i, name in enumerate(("Area", "Now", "Goal", "Difference", "Why it matters", "Next step", "By when")): s.write(3, i, t(name), b.head)
    whole, day = b.f(border=1, border_color="#DCE4DA", bg_color="#FBFCF8"), b.f(border=1, border_color="#DCE4DA", num_format="dd.mm.yyyy")
    for i, name in enumerate(("Health", "Work", "Learning", "Family and friends", "Money", "Rest", "", "")):
        r = 4 + i; s.set_row(r, 34); s.write(r, 0, t(name) if name else "", b.name); s.write_blank(r, 1, None, whole); s.write_blank(r, 2, None, whole)
        s.write_formula(r, 3, f'=IF(COUNT(B{r + 1}:C{r + 1})=2,C{r + 1}-B{r + 1},"")', b.sum, ""); s.write_blank(r, 4, None, b.wrap); s.write_blank(r, 5, None, b.wrap); s.write_blank(r, 6, None, day)
    s.data_validation(4, 1, 11, 2, {"validate": "integer", "criteria": "between", "minimum": 1, "maximum": 10}); s.conditional_format(4, 3, 11, 3, {"type": "data_bar", "bar_color": "#E7B357"})
    c = b.book.add_chart({"type": "radar", "subtype": "with_markers"}); sheet = s.get_name()
    for column, name, colour in ((2, "Goal", "#E7B357"), (1, "Now", "#2F9A62")): c.add_series({"name": t(name), "categories": [sheet, 4, 0, 9, 0], "values": [sheet, 4, column, 9, column], "line": {"color": colour, "width": 2.5}, "marker": {"type": "circle", "size": 6, "fill": {"color": colour}, "border": {"color": colour}}})
    c.set_legend({"position": "bottom"}); c.set_y_axis({"min": 0, "max": 10}); c.set_size({"width": 520, "height": 340}); s.insert_chart(13, 0, c); b.close(32)

def goals(language):
    b = Book("goal-tracker", "Goal tracker", "Write what you reached each week. The last columns show how close you are.", language, [26, 10, 10] + [6] * 12 + [12, 11], True); s, t = b.sheet, b.t
    for i, name in enumerate([t("Goal"), t("Unit"), t("A week"), *range(1, 13), t("Average"), t("Reached")]): s.write(3, i, name, b.head)
    for r in range(4, 14):
        first = (t("Learning"), t("hours"), 3) if r == 4 else (t("Sport"), t("hours"), 3) if r == 5 else ("", "", "")
        for c, value in enumerate(first): s.write(r, c, value, b.name if c == 0 else b.input)
        for c in range(3, 15): s.write_blank(r, c, None, b.input)
        s.write_formula(r, 15, f'=IF(COUNT(D{r + 1}:O{r + 1})=0,"",AVERAGE(D{r + 1}:O{r + 1}))', b.sum, ""); s.write_formula(r, 16, f'=IF(OR(P{r + 1}="",N(C{r + 1})=0),"",P{r + 1}/C{r + 1})', b.share, "")
        s.conditional_format(r, 3, r, 14, {"type": "formula", "criteria": f"=AND(D{r + 1}<>\"\",N($C{r + 1})>0,D{r + 1}>=$C{r + 1})", "format": b.book.add_format({"bg_color": "#9ADDBB"})})
    s.conditional_format(4, 16, 13, 16, {"type": "data_bar", "bar_color": "#7FD3A0", "min_type": "num", "max_type": "num", "min_value": 0, "max_value": 1}); b.close(15)

def energy(language):
    b = Book("energy-tracker", "Energy and recovery tracker", "One line a day. After a few weeks, compare your energy after short and long nights.", language, [13, 12, 12, 14, 34, 3, 38, 10], True); s, t = b.sheet, b.t
    for i, name in enumerate(("Date", "Sleep, hours", "Energy, 1 to 5", "Movement, minutes", "Note")): s.write(3, i, t(name), b.head)
    day, whole = b.f(border=1, border_color="#DCE4DA", num_format="dd.mm.yyyy"), b.f(border=1, border_color="#DCE4DA", bg_color="#FBFCF8")
    for r in range(4, 46): s.write_blank(r, 0, None, day); s.write_blank(r, 1, None, b.input); s.write_blank(r, 2, None, whole); s.write_blank(r, 3, None, whole); s.write_blank(r, 4, None, b.cell)
    s.data_validation(4, 2, 45, 2, {"validate": "integer", "criteria": "between", "minimum": 1, "maximum": 5}); s.conditional_format(4, 2, 45, 2, {"type": "data_bar", "bar_color": "#7FD3A0", "min_type": "num", "max_type": "num", "min_value": 0, "max_value": 5}); s.freeze_panes(4, 0)
    s.write(3, 6, t("Average"), b.head); s.write(3, 7, "", b.head)
    for i, (name, formula) in enumerate((("Sleep, hours", "AVERAGE(B5:B46)"), ("Energy, 1 to 5", "AVERAGE(C5:C46)"), ("Movement, minutes", "AVERAGE(D5:D46)"), ("Energy after 7 hours of sleep or more", 'AVERAGEIF(B5:B46,">=7",C5:C46)'), ("Energy after less than 7 hours", 'AVERAGEIF(B5:B46,"<7",C5:C46)'))):
        s.write(4 + i, 6, t(name), b.name); s.write_formula(4 + i, 7, f'=IFERROR({formula},"")', b.sum, "")
    c = b.book.add_chart({"type": "line"}); sheet = s.get_name()
    c.add_series({"name": t("Sleep, hours"), "values": [sheet, 4, 1, 45, 1], "line": {"color": "#6FA3EA", "width": 2}}); c.add_series({"name": t("Energy, 1 to 5"), "values": [sheet, 4, 2, 45, 2], "line": {"color": "#2F9A62", "width": 2}})
    c.set_legend({"position": "bottom"}); c.set_y_axis({"min": 0}); c.set_size({"width": 520, "height": 300}); s.insert_chart(11, 6, c); b.close(47)

# ---------- the PDF pages, A4 ----------
W, H, M = 595, 842, 40
def paper(file, title, hint, language):
    t = lambda text: WORDS[text][LANGUAGES.index(language)]
    c = canvas.Canvas(str(OUT / f"{file}-{language}.pdf"), pagesize=(W, H), invariant=1); c.setTitle(t(title)); c.setAuthor("LifeAlpha")
    c.setFillColor(HexColor("#172820")); c.setFont("Bold", 22); c.drawString(M, H - 64, t(title)); c.setFillColor(HexColor("#56675E")); c.setFont("Text", 10); c.drawString(M, H - 82, t(hint))
    c.setFont("Text", 9); c.setFillColor(HexColor("#24664E")); last = t("LifeAlpha counts this for you: lifealpha.app"); c.drawString(M, 30, last); c.linkURL(LINK, (M, 24, M + pdfmetrics.stringWidth(last, "Text", 9), 42)); return c, t
def text(c, x, y, words, size=10, font="Text", colour="#172820", width=None, middle=False):
    while width and pdfmetrics.stringWidth(words, font, size) > width: size -= .25
    c.setFillColor(HexColor(colour)); c.setFont(font, size); (c.drawCentredString if middle else c.drawString)(x, y, words)
def box(c, x, y, w, h, fill=None):
    c.setStrokeColor(HexColor("#CBDACA")); c.setFillColor(HexColor(fill or "#FFFFFF")); c.roundRect(x, y, w, h, 4, stroke=1, fill=1)

def scorecard(language):
    c, t = paper("weekly-scorecard", "Weekly scorecard", "Tick what you did. Ten minutes on Sunday are enough.", language); y, first, step = H - 122, 214, (W - 2 * M - 214) / 7
    for i, day in enumerate(t("Mon Tue Wed Thu Fri Sat Sun").split()): text(c, M + first + step * (i + .5), y, day, 10, "Bold", middle=True)
    for row in ("Slept 7 hours or more", "Moved for 20 minutes", "Most important task done", "Time with family or friends", "Read or learned", "Phone away in the evening"):
        y -= 40; text(c, M, y + 9, t(row), 11, width=first - 10)
        for i in range(7): box(c, M + first + step * (i + .5) - 12, y, 24, 24)
    y -= 46; box(c, M, y, W - 2 * M, 32, "#EEF5EE"); text(c, M + 14, y + 11, t("Ticks of 42") + ":", 11, "Bold")
    for question in ("What went well?", "What did I learn?", "One thing I change next week"):
        y -= 26; text(c, M, y, t(question), 11, "Bold"); y -= 88; box(c, M, y, W - 2 * M, 78)
    c.save()
def balance(language):
    c, t = paper("work-life-balance-planner", "Work-life balance planner", "Plan your own time first, then everything else around it.", language); y = H - 116
    text(c, M, y, t("Fixed times this week"), 12, "Bold"); text(c, M + 214, y, t("Day and time"), 10, colour="#56675E")
    for row in ("Family and friends", "Sport", "Learning", "Rest"): y -= 34; text(c, M, y + 9, t(row), 11, width=200); box(c, M + 214, y, W - 2 * M - 214, 26)
    y -= 34; first, step = 78, (W - 2 * M - 78) / 7
    for i, day in enumerate(t("Mon Tue Wed Thu Fri Sat Sun").split()): text(c, M + first + step * (i + .5), y, day, 10, "Bold", middle=True)
    y -= 8
    for part in ("Morning", "Afternoon", "Evening"):
        y -= 108; text(c, M, y + 48, t(part), 10, "Bold", width=first - 8)
        for i in range(7): box(c, M + first + step * i + 2, y, step - 4, 102)
    y -= 34; text(c, M, y, t("Hours of my own: 168 minus sleep, work and duties"), 11, "Bold", width=W - 2 * M); y -= 40
    text(c, M, y + 9, "168", 13, "Bold")
    for i, sign in enumerate("−−−="): x = M + 40 + i * 119; text(c, x, y + 9, sign, 13, "Bold"); box(c, x + 20, y, 84, 28, "#EEF5EE" if sign == "=" else None)
    c.save()

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True); fonts = Path("/usr/share/fonts/truetype/dejavu"); pdfmetrics.registerFont(TTFont("Text", str(fonts / "DejaVuSans.ttf"))); pdfmetrics.registerFont(TTFont("Bold", str(fonts / "DejaVuSans-Bold.ttf")))
    for language in LANGUAGES:
        for template in (planner, audit, matrix, scorecard, goals, balance, energy): template(language)
    print(len(list(OUT.iterdir())), "files,", sum(f.stat().st_size for f in OUT.iterdir()) // 1024, "KB")
