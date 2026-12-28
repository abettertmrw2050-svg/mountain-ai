from huts import *
import csv,sys
CHK='2026-12-27'
ch=ch+['n2942145669']
# difficulty in the park's own trail list, as republished by viaggiando-italia.it
PL=dict(x.split(':') for x in 'A1:E A3:E A4:E A6:EE A9:E B1:E B4:E C1:E C3:E C5:E E6:EE F1:EE F10:EE F2:E F6:E I1:E K3:EE K4:E K6:E L1:E M1:EE M7:EE M10:EE N1:E N2:EE N4:E O5:E P3:E Q7:T U2:E W3:EE Y1:E Y6:E Y7:E Y8:E'.split())
OLD={'F2'}
L=lambda it,en:{'it':it,'en':en}
MOL='https://www.altromolise.it/parco-dabruzzo-accessi-regolati-su-tre-sentieri-dal-25-luglio'
REG='https://www.regione.lazio.it/sites/default/files/PIANO_PNALM_2022/PNALM_Piano%20del%20Parco%20-%20Regolamento.pdf'
PARK='https://www.parcoabruzzo.it/rete-sentieristica.php'
cham=dict(type='seasonal_guided_only',text=L("D'estate si percorre solo con guida e prenotazione, per proteggere il camoscio. Nel 2026: dal 25 luglio al 13 settembre, chiuso il lunedì. Date 2027 da verificare con il Parco.","In summer, guided and booked visits only, to protect the chamois. In 2026: 25 July to 13 September, closed on Mondays. Check 2027 dates with the park."),last_known={'from':'2026-07-25','to':'2026-09-13'},source=MOL,park_url=PARK,checked=CHK,confidence='press report, weekday dates match 2026; park page not readable')
bear=dict(type='seasonal_guided_only',text=L("Tra agosto e settembre il tratto comune ai sentieri C5 e B4, tra il valico di Val Callano e Valle Carbonara, è limitato per proteggere l'orso. Nel 2025 (2 agosto - 21 settembre) solo con guida, massimo 10 persone al giorno. Verificare con il Parco.","In August and September the stretch shared by trails C5 and B4, between the Val Callano pass and Valle Carbonara, is limited to protect the bear. In 2025 (2 August to 21 September) it was guided only, at most 10 people a day. Check with the park."),last_known={'from':'2025-08-02','to':'2025-09-21'},source='https://www.ildolomiti.it/ambiente/2025/via-libera-solo-alle-escursioni-a-pagamento-con-le-guide-del-parco-numero-chiuso-su-alcuni-sentieri-per-tutelare-gli-orsi-massimo-10-persone-al-giorno',park_url=PARK,checked=CHK,confidence='2025 confirmed by press; a 2026 window to 20 September appears in a headline whose year could not be confirmed')
f10=dict(type='possible_spring_closure',text=L("Il Parco può chiudere il sentiero F10 in primavera per proteggere gli orsi: nel 2025 fu chiuso da fine maggio al 15 giugno. Verificare con il Parco.","The park may close trail F10 in spring to protect the bears: in 2025 it closed from late May to 15 June. Check with the park."),last_known={'from':'2025-05-27','to':'2025-06-15'},source='https://www.isnews.it/2025/05/27/pnalm-troppi-curiosi-sentiero-chiuso-per-la-tutela-dellorso/',park_url=PARK,checked=CHK,confidence='2025 confirmed by press; no 2026 closure found, which does not prove there was none')
RES={'I1':cham,'F1':cham,'L1':cham,'C5':bear,'B4':bear,'F10':f10}
MTV='https://www.montagna.tv/261118/il-signore-del-parco-in-vetta-al-monte-marsicano/'
reserve=lambda it,en:dict(type='closed_all_year',text=L(it,en),source=MTV,park_url=PARK,checked=CHK,confidence='one press source, 2025-08-22')
PA={'n1324420110':[reserve("La cima è nella riserva integrale, chiusa tutto l'anno secondo Montagna.TV (agosto 2025).","The summit is in the strict reserve, closed all year according to Montagna.TV (August 2025).")]}
PA['n26863897']=PA['n2942145669']=[reserve("Il versante nord-est è nella riserva integrale, chiuso tutto l'anno secondo Montagna.TV (agosto 2025).","The north-east side is in the strict reserve, closed all year according to Montagna.TV (August 2025).")]
W='https://www.wildlifeadventures.it/it/'
def A(it,en,u,kind,season=None): return dict(type=kind,text=L(it,en),url=u,season=season,checked=CHK)
mars=A("Escursione guidata in vetta da Pescasseroli: circa 17 km, 8-9 ore, impegnativa.","Guided summit hike from Pescasseroli: about 17 km, 8 to 9 hours, demanding.",W+'esperienze/il-monte-marsicano-tra-orsi-cervi-e-camosci','guided_hike','spring, autumn')
terr=A("Ciaspolata guidata nella Valle di Terraegna, ai piedi della cresta: circa 12 km, 6 ore.","Guided snowshoe walk in the Terraegna valley, below the ridge: about 12 km, 6 hours.",W+'esperienze/con-le-ciaspole-nella-valle-di-terraegna','snowshoe','winter')
rose=A("Itinerario della Val di Rose fino al Rifugio di Forca Resuni (1952 m): circa 3 ore a salire, luogo da camosci.","Val di Rose walk to the Forca Resuni hut (1,952 m): about 3 hours up, chamois country.",'https://www.parcoabruzzo.it/iti_dettaglio.php?id_iti=1824','hike')
rosso=lambda it,en:A(it,en,W+'rifugio-di-prato-rosso','hut_stay','all year, booking required')
ACT={'n26863897':[mars,rosso("Notte in autogestione al Rifugio di Prato Rosso (1536 m, 8 posti), a circa 3 ore dalla cima.","Self-catered night at the Prato Rosso hut (1,536 m, 8 beds), about 3 hours from the summit.")],
'n2942145669':[mars],'n26863932':[rose],'n1327345091':[rose],
'n1323033863':[A("Escursione guidata dalla Val Fondillo: circa 10 km, 7 ore, con tratti esposti in cresta.","Guided hike from Val Fondillo: about 10 km, 7 hours, with exposed sections on the ridge.",W+'esperienze/monte-amaro-di-opi-evoluzioni-ad-alta-quota','guided_hike','spring, autumn')],
'n2365956252':[A("Escursione guidata in vetta dal Pianoro Le Forme per il Passo dei Monaci: circa 13 km, 7 ore.","Guided summit hike from Pianoro Le Forme over the Passo dei Monaci: about 13 km, 7 hours.",W+'esperienze/monte-meta-una-terrazza-su-tre-regioni','guided_hike')],
'n1342727064':[terr],
'n6044116102':[terr,rosso("Notte in autogestione al Rifugio di Prato Rosso (1536 m, 8 posti), a circa 3 ore dalla cima.","Self-catered night at the Prato Rosso hut (1,536 m, 8 beds), about 3 hours from the summit.")],
'n1325310595':[A("Itinerario con le ciaspole nella Valle di Ziomas, dalla SR479 poco oltre Passo Godi.","Snowshoe route in the Ziomas valley, from the SR479 just past Passo Godi.",W+'magazine/escursioni-ciaspole-pescasseroli-inverno','snowshoe','winter')],
'n7454314581':[A("Sci di discesa agli impianti di Pescasseroli.","Downhill skiing at the Pescasseroli lifts.",'https://www.sciareapescasseroli.it/','ski','winter')]}
OUT={}
for c in ch:
    p=PP[c];q=Point(T(p['lon'],p['lat']));tr=[]
    for i,(r,g) in G.items():
        t=r['tags'];d=g.distance(q);ref=t.get('ref')
        if d>600 or not ref or ref=='ac': continue
        m=re.match(r'([A-Z]\d+) on white',t.get('symbol',''));pr=m.group(1) if m else ref
        si=ref=='SI'
        o=t.get('cai_scale');k=PL.get(pr) if (t.get('operator','').startswith('Parco') or re.match(r'^[A-Z]\d+$',pr)) and not si else None
        rk=['T','E','EE'];diff=max([x for x in (o,k) if x in rk],key=rk.index,default=None)
        num=lambda v:(float(v.replace(',','.')) if v and re.fullmatch(r'[\d.,]+',v) else None)
        e=dict(ref=pr,name=('Sentiero Italia CAI: ' if si else '')+f"{t.get('from')} - {t.get('to')}".replace('Prqato','Prato'),start=(t.get('from') or '').replace('Prqato','Prato'),end=t.get('to'),difficulty=diff,difficulty_osm=o,difficulty_park_list=k,length_km=num(t.get('distance')),ascent_m=num(t.get('ascent')),time_forward=t.get('duration:forward'),reach='summit' if d<=60 else 'near',distance_to_summit_m=round(d),
          url=t.get('website') or f'https://www.openstreetmap.org/relation/{i}',osm_relation=i,surveyed=t.get('survey:date'),restrictions=[RES[pr]] if pr in RES else [])
        if pr!=ref and not si:e['ref_regional']=ref
        tr.append({a:b for a,b in e.items() if b not in(None,'')})
    tr.sort(key=lambda e:e['distance_to_summit_m']);
    s=[e for e in tr if e['reach']=='summit'];tr=(s+[e for e in tr if e['reach']!='summit'])[:max(3,len(s))]
    hu=sorted(({'name':a[0].upper()+a[1:],'distance_km':round(g.distance(q)/1000,1),'osm_id':b,'url':f'https://www.openstreetmap.org/way/{b[1:]}','status':'unconfirmed'} for a,b,g in H if g.distance(q)<3000 and re.match('rifugio .|stazzo di monte marsicano',a,re.I)),key=lambda h:h['distance_km'])[:2]
    v=dict(name=p['name'],height_m=p['height_m'],trails=tr,huts=hu,activities=ACT.get(c,[]),access=PA.get(c,[]))
    if not s: v['no_summit_trail']=L("Nessun sentiero segnato fino in cima nei dati OpenStreetMap.","No marked trail to the summit in OpenStreetMap data.")
    OUT[c]=v
AREA=dict(checked=CHK,activities=[
 A("Centro visita di Pescasseroli: museo naturalistico, animali del parco e giardino appenninico.","Pescasseroli visitor centre: natural history museum, park animals and Apennine garden.",'https://www.italia.it/it/abruzzo/pescasseroli/musei/centro-visita-di-pescasseroli','visit'),
 A("Centro del Lupo a Civitella Alfedena: museo e area faunistica.","Wolf centre in Civitella Alfedena: museum and wildlife enclosure.",'https://www.italia.it/it/abruzzo/civitella-alfedena/musei/centro-visite-del-lupo','visit'),
 A("Ciaspolata facile nella Difesa di Pescasseroli: circa 3 ore, adatta a chi comincia.","Easy snowshoe walk in the Difesa di Pescasseroli forest: about 3 hours, suitable for beginners.",W+'esperienze/i-boschi-della-difesa-di-pescasseroli-con-le-ciaspole','snowshoe','winter')],
 rules_unconfirmed=dict(note="From the 2022 park regulation text, whose resolution number and date are blank. The Park Plan got its last regional approval on 30 July 2026, but no source says this regulation is in force. Do not show as current rules.",source=REG,items=["Zones A and B: stay on authorised trails","Dogs: banned in zone A; on a leash, with a muzzle and on listed routes only in zone B","Bikes and horses: banned in zone A; listed routes only in zone B","No walking in zones A and B from 22:00 until an hour before dawn","No bivouacking; camping in authorised areas only","Drones need park authorisation","C5 and B4 closed from the first Saturday of August to the third Sunday of September"]),
 sources=[dict(what="Trail routes, start and end points, CAI difficulty, length, ascent, time, huts",source="OpenStreetMap: planet file 2026-12-21 for routes, Overture Maps 2026-12-16.0 for path geometry and huts",licence="ODbL 1.0",reuse="yes",credit="© OpenStreetMap contributors, linked to https://www.openstreetmap.org/copyright; Overture Maps Foundation"),
 dict(what="Second difficulty value (difficulty_park_list)",source="https://www.viaggiando-italia.it/sentieri-nel-parco-nazionale-dabruzzo-lazio-e-molise-ecco-lelenco-completo-con-i-dettagli/",licence="none stated",reuse="single facts used for comparison; ask the park before copying the list"),
 dict(what="Activities and access limits",source="linked on each record",licence="none stated or all rights reserved",reuse="our own short wording plus a link; no text or photos copied"),
 dict(what="Park website (trail pages)",source=PARK,licence="© Ente Parco",reuse="link only; the site blocks automated reading of its trail pages")])
base='/mnt/project-files/'
S=lambda o,f:open(f,'w').write(json.dumps(o,ensure_ascii=False,indent=1))
S(OUT,base+'panorama/trails.json');S(AREA,base+'abruzzo-trails/area.json');S(OUT,'/root/data/trails.json')
with open(base+'abruzzo-trails/trails.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f);w.writerow(['Peak','Height m','OSM id','Trail','Start','End','Difficulty','Length km','Reaches','Metres from summit','Access limit','Link'])
    for c,v in OUT.items():
        for e in v['trails'] or [{}]:
            w.writerow([v['name'],v['height_m'],c,e.get('ref','none marked'),e.get('start'),e.get('end'),e.get('difficulty'),e.get('length_km'),e.get('reach'),e.get('distance_to_summit_m'),' '.join(x['text']['en'] for x in e.get('restrictions',[])+v['access']),e.get('url')])
if __name__=='__main__':
    print('-----')
    for c,v in OUT.items(): print(v['name'],v['height_m'],[(e['ref'],e.get('ref_regional'),e.get('difficulty'),e.get('difficulty_osm'),e.get('difficulty_park_list'),e['reach'],e['distance_to_summit_m'],e.get('length_km'),e['start'],e['url'][-22:]) for e in v['trails']],[(h['name'],h['distance_km']) for h in v['huts']],len(v['activities']))
