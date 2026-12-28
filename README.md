# Urbanos de Lugo

### 👉 [**urbanos-lugo.github.io**](https://urbanos-lugo.github.io/)

**Cando pasa o teu bus en Lugo.** Todas as liñas, todas as paradas e a hora á que
pasan, nunha web lixeira que funciona sen cobertura.

> **Non é a app oficial.** Non está feita, revisada nin respaldada por AULUSA, Grupo
> Monbus nin o Concello de Lugo. Le os horarios da concesionaria, Monbus Urbanos, en
> <https://buslugo.com>, unha web independente. Se algo depende dun horario, manda a concesionaria.

> [Castellano](README.es.md) · [English](README.en.md)
>
> Esas dúas son resumos dunha pantalla, non traducións deste documento. Este é longo e
> está cheo de cifras medidas, e tres copias delas serían tres sitios onde unha medición
> pode quedar vella sen que ninguén o note. O que si vai nos tres
> idiomas é o que non se pode dicir só nun: que isto non é oficial, e que ningunha hora
> desta web é unha medición.

---

## Para que serve

**Chegas a unha parada e queres saber canto falta.** Escaneas o código do poste co
móbil, ou buscas a parada polo nome, e tes a lista do que vén: a liña, a onde vai e
os minutos.

**Non sabes que bus coller.** Escribes de onde saes e a onde vas —unha rúa, unha praza,
o hospital— e dá o traxecto: canto camiñas, que liña colles, onde baixas e a que hora
chegas.

**Queres ver por onde pasan.** O mapa amosa as 24 liñas cos seus percorridos reais polas
rúas, as 429 paradas, e a túa posición se lla dás.

**Vaste baixar nunha parada que non coñeces.** Pon unha alarma e o móbil avísate cando
estás preto, para non ir mirando pola ventá.

**Vas no bus e non queres pasarte.** Prémelle a **«Vou nesta»** ao traxecto e a pantalla
conta as paradas que faltan contra o teu GPS, di cantos minutos quedan segundo o cadro, e
avísate antes de baixar — tamén no transbordo.

**Non tes datos no móbil.** Unha vez aberta, funciona sen conexión. Os horarios van
dentro; non fai falta rede para consultalos. Que é o normal nunha marquesiña.

### Instálaa como unha app

Ábrea no móbil e dálle a **«Engadir á pantalla de inicio»**. Queda cunha icona coma
calquera outra aplicación, abre a pantalla completa e arranca sen conexión.

### O que esta app NON pode facer

**Non sabe onde está o bus.** Ninguén o publica: esta rede non emite a posición dos
vehículos, nin en aberto nin en pechado. Así que **ningunha hora desta web é unha
medición**; ou é a que o operador imprime no seu cadro, ou é un cálculo feito a partir
dela. E cada hora na pantalla di cal das dúas é:

| | |
| :--- | :--- |
| `HORARIO OFICIAL` | O operador publica esa hora para esa parada. |
| `~ ESTIMADO` | Saída de cabeceira publicada, máis o tempo de percorrido medido por estrada. |

Chega á parada uns minutos antes. É o consello que dá a propia app, e a razón pola que
existe esa segunda etiqueta en vez de finxir que o sabe todo.

---

# Documentación técnica

Como está feito, de onde saen os datos, como se verifica e como se despregar. Se só
querías consultar o bus, o enlace está arriba.

## Nun minuto

| | |
| :--- | :--- |
| **Que é** | Unha aplicación web progresiva que le os cadros horarios publicados do bus urbano de Lugo e calcula no navegador chegadas, traxectos e onde debería ir cada bus. Ningunha hora é unha medición, e cada unha di se é a publicada ou unha estimada. |
| **Arquitectura** | Sitio estático en GitHub Pages: todo o cálculo ocorre no cliente, sobre JSON xerados no build. Só dúas cousas precisan servidor, polo CORS —os avisos de buslugo.com e os minutos detrás do QR dun poste—, e sírveas un worker en Cloudflare Workers ou o `server.ts` de Express. |
| **Pila** | React 19, Vite 8, Tailwind 4, MapLibre GL e TypeScript estrito; pnpm e Node 22 ou superior. |
| **Datos** | 24 liñas, 48 sentidos, 429 paradas (275 co código no poste) e 436 km de rede, xerados desde buslugo.com, OpenStreetMap e OSRM por un pipeline reproducible, coas fontes gardadas como instantáneas. |
| **Sen conexión** | Service Worker. Os horarios, a rede peonil de Lugo (21.175 cruces, con altitude) e o enrutador A\* van dentro: un traxecto calcúlase no teléfono, sen rede e sen terceiros. |
| **Calidade** | Cinco portas en cada push —tipos, a suite de comprobacións, a política do repositorio, varreduras sobre o dataset enteiro e o build— e unha auditoría WCAG 2.2 A e AA nun navegador real, estado por estado e tarefa por tarefa co dedo. `main` só acepta un commit coa CI verde. |
| **Idiomas** | Galego, castelán e inglés, cun enderezo por idioma. |
| **Licenzas** | Código MIT; os trazados derivados de OpenStreetMap, ODbL ([`DATA.md`](DATA.md)). |

## Índice

1. [Que fai](#que-fai)
2. [De onde saen os datos](#de-onde-saen-os-datos)
3. [Cifras da rede](#cifras-da-rede)
4. [Arquitectura](#arquitectura)
5. [Estrutura do repositorio](#estrutura-do-repositorio)
6. [Nunca mentir coas horas](#nunca-mentir-coas-horas)
7. [Motor de horarios](#motor-de-horarios)
8. [Planificador](#planificador)
9. [Buscador](#buscador)
10. [API REST](#api-rest)
11. [Tecnoloxías](#tecnoloxías): sen conexión, tamaño, tipos, vocabulario visual, seguridade e accesibilidade
12. [Tres idiomas](#tres-idiomas)
13. [Móbil e escritorio](#móbil-e-escritorio)
14. [Despregue](#despregue)
15. [Instalación](#instalación)
16. [Rexenerar os datos](#rexenerar-os-datos)
17. [Verificación](#verificación)
18. [Limitacións coñecidas](#limitacións-coñecidas)
19. [Contribuír](#contribuír) e [Licenza](#licenza)
20. [O que queda e ideas para máis adiante](#o-que-queda-e-ideas-para-máis-adiante)

---

## Que fai

### Taboleiro de chegadas
Próximos pasos en calquera parada, calculados a partir do **cadro horario publicado polo
operador**, non dunha simulación. Fóra do horario de servizo o taboleiro queda baleiro e
indícase a primeira saída da xornada seguinte, en lugar de inventar buses.

Cada hora leva a súa etiqueta: `HORARIO OFICIAL` cando o operador publica esa hora para
esa parada e `~ ESTIMADO` cando se deduce. Ver
[Nunca mentir coas horas](#nunca-mentir-coas-horas).

Dúas maneiras de ler o mesmo taboleiro: **Próximas**, todas as liñas en orde de chegada,
para cando colles o primeiro que veña; e **Por liña**, agrupado e ordenado polo número
que vai pintado no bus, coas seguintes saídas de cada unha e a súa cadencia, para cando
agardas por unha en concreto.

"Próximas" chega ata os 60 minutos; o que quede fóra anúnciase ("6 saídas máis despois
da próxima hora") en lugar de cortarse en silencio. "Por liña" non ten horizonte, porque
aí a pregunta xa é de planificación.

**A outra hora, e noutro día.** Pregado baixo a lista, o taboleiro lese a calquera hora e
co horario de calquera tipo de día: un venres á noite, «Sábados» ás 07:30 le o sábado
seguinte, e un festivo conta como domingo. A frase de enriba di cal, «Paso previsto mañá ás
07:30», e a seguinte saída dun taboleiro baleiro cóntase desde esa hora.

**Cun dedo enriba, as filas non se moven.** O taboleiro lese outra vez cada 15 segundos e
ao espertar o teléfono, e un bus que marcha sube todas as filas: os botóns da seguinte
chegaban baixo o dedo que ía tocar a de enriba. Mentres hai un dedo no taboleiro, a
lectura agarda a que se levante, ata un refresco.

Nas paradas que non son punto horario publicado —405 das 429— todas as horas son
estimadas, e o taboleiro explica por que en lugar de deixalo a interpretación.

**As accións levan o seu nome á vista.** Gardar, Mapa, Como chegar, Avisarme e Compartir:
cada icona coa súa palabra debaixo, porque unha estrela ou un avión de papel non lle din
nada a quen non os coñece, e o nome só o oía o lector de pantalla. A palabra é parte do
nome que le o lector («Gardar parada», «Ver no mapa»), así que o control por voz atopa o
que se ve (2.5.3); `pnpm test` compróbao nos tres idiomas, que o navegador só audita nun.
Van cinco nunha fila cando collen (65 px cada unha nun móbil de 375 px) e tres por fila
cando non, a 320 px ou co texto grande, sen que ningunha palabra saia do seu botón. A
páxina dunha liña fai o mesmo con Gardar e Compartir. A barra de enriba segue só con
iconas, sempre as mesmas tres, cada unha co seu nome para o lector.

**Un bus que vai tarde non desaparece.** Unha saída segue no taboleiro cinco minutos
despois da súa hora, marcada como «hai 3 min» e non como «Chegando», porque esta web non
sabe onde está o bus e só sabe que a hora pasou; o mesmo na folla do mapa e nas paradas
gardadas, con unha regra só. Cinco minutos, e non outro número, porque
son os que cobren o 84% dos atrasos medidos contra o seguimento do propio operador.

**Outras liñas preto**, pregado, son as que non paran nese poste pero si a menos de 400 m
a pé: o número abre a liña, e o nome do poste onde pasa abre o seu taboleiro, que é o que
quere saber quen está agardando noutro.

### Avisos de bus e de baixada
Dous avisos, os dous opcionais:

- **"Avisar 5 min antes"** en calquera saída do taboleiro —nun móbil, a campá con
  «Avisar» ao lado alí onde a liña da saída ten sitio para as dúas (18,38 rem medidos
  nos tres idiomas), e só a campá a 320 px, co texto grande ou en «Por liña», sempre co
  nome enteiro para o lector de pantalla—, para non perder o bus por despiste. Avisa dese
  bus e de ningún outro da súa liña, aínda que mentres se mire o taboleiro doutra hora.
  Os cinco minutos poden ser tres ou dez en **Axustes** («Avisarme antes do bus»), e o
  botón di os que se escolleron.
- **"Avisarme antes de baixar aquí"** («Baixar aquí» baixo a campá), que soa ao achegarte
  a menos de 300 m da parada elixida, para non pasarte de largo. É para quen vai no bus:
  posto xa a menos de 300 m —no poste onde se espera, chegado polo seu QR—, non soa, e di a
  que distancia está. Mirar outra parada non o apaga: alí di para cal está posto, cun
  «Apagar». As campás das saídas tampouco se apagan ao mirar outra parada, e a
  mensaxe di «segundo o horario», porque nada aquí é unha medición.

**Ao soar, a app di por que** nunha franxa enriba de calquera pestana. **Pechar o navegador non os apaga**: gárdanse
no aparello dúas horas, e ao abrir a app na pantalla que sexa seguen postos. Antes o da parada
desaparecía co navegador sen dicir nada, e o que soaba só se lía no taboleiro.

Antes, os dous se apagaban sen dicilo ao abrir outra parada, e ese aviso posto no propio
poste soaba ao momento co «Prepárate para baixar».

Ambos usan vibración, son e notificación do sistema se a concedes; nun teléfono, onde a
páxina non pode facela, amósaa o *service worker*, e tocala abre a app. O son son tres pares de
pitidos en menos de tres segundos, co volume multimedia. A vibración depende do navegador: Chrome en
Android vibra; Firefox ten esa función apagada e o iPhone non a ten, e alí quedan o son e a notificación. Funcionan só coa
pantalla aberta: unha páxina web non pode espertarse en segundo plano, e a interface dío
en lugar de dar a entender o contrario. O segundo é tamén o que soa na pantalla
[«Vou nesta»](#vou-nesta-a-pantalla-para-a-viaxe) do planificador: a mesma alarma, chamada
desde outro sitio.

### A portada son as túas paradas
O tab de paradas abre nas **gardadas**, xa coas súas próximas saídas: o caso habitual
custa cero toques e cero escritura. Nunha gardada onde hoxe xa non queda ningún bus, a
tarxeta di cal é o seguinte —a liña, o día se non é hoxe e a hora co seu `~` se é
calculada—, como fai o taboleiro da mesma parada, en lugar de quedar nun nome sen máis. Debaixo, as **vistas hai pouco** —as últimas seis que
abriches, gardadas só como identificadores— porque buscar unha parada faino todo o mundo
e gardala case ninguén, e a segunda visita non debería custar escribir outra vez.
«Borrar» vacíaas e o mesmo botón pasa a dicir «Desfacer», como en Ruta. E
debaixo, **Atopar unha parada**, con ou sen gardadas, cos dous camiños que non piden
escribir, un ao carón do outro e baixos na pantalla, onde chega o polgar: **Preto de min**,
que precisa permiso de localización e non inventa distancias se llo negas, e **Escanear
QR**, o lector do código do poste (no ordenador tamén está ao carón do buscador de arriba). Coa letra
grande van un debaixo do outro. A portada baleira xa non trae o seu propio botón do lector:
estaría dúas veces.

As gardadas viven só neste dispositivo, sen conta, así que o panel das gardadas ten
**Pasar a outro dispositivo**: un QR coa ligazón que as leva, e un botón para compartila. As
paradas e as liñas van despois do `#` (`#gardadas=&p=s1&l=1.1`), a parte dun enderezo que o
navegador non manda ao servidor. Abrila no outro móbil —coa cámara, co lector QR da app ou
tocando a ligazón— abre alí o panel das gardadas coas que trae e aínda non ten, e non engade
nada ata premer «Engadilas ás miñas»; unha parada ou liña que a app non coñece queda fóra.
O QR debúxase no propio teléfono (`uqr`, un anaco de 10 KB que se carga ao abrir o panel se
hai algunha gardada). Nun iPhone, a app instalada na pantalla de inicio non comparte o que
garda con Safari: alí a ligazón pégase no campo do lector QR.

**Axustes** é unha pantalla propia, en «Máis» no móbil e ao pé do rail do escritorio, xunto
a Avisos e Tarifas: aparencia, tamaño do texto e pestana de entrada; os minutos do
aviso dunha saída e se se ve a franxa nocturna de «sen servizo»; e o que garda este móbil,
contado (paradas e liñas gardadas, paradas vistas hai pouco, rutas recentes), co código
para pasar as gardadas a outro teléfono e «Borrar todo o gardado», que se volve
«Desfacer» mentres a pantalla segue aberta, como «Borrar» nas vistas hai pouco. Ao pé, a
versión. O idioma non vai en Axustes, senón á vista ao abrir «Máis» no móbil e ao pé do rail
no escritorio: quen non le o idioma en que está a app ten que dar con el sen ler unha palabra.

Quen vai sempre directo a outra pestana pode escollela en **Axustes**, en **Abrir en**
(Paradas, Liñas, Mapa ou Ruta): o enderezo de entrada, e a app instalada, abren nela, e o nome
da app, no alto de «Máis» no móbil e na barra do escritorio, leva á súa primeira pantalla. Só
se garda a escolla, neste dispositivo, e unha ligazón que nomea unha pestana, unha parada
ou unha liña segue abrindo o que nomea.

O mapa pequeno de **preto de min**, e o dos postes arredor dunha parada no seu taboleiro,
**numera cada parada pola súa distancia**, co mesmo número na súa fila da lista, e escribe
o nome ao carón. O teu punto leva o círculo da
precisión e, nun teléfono con compás, cara a onde miras (no mapa da rede, abaixo); e un
camiño a pé, polas beirarrúas e calculado no dispositivo, chega ata a parada máis próxima.

### Mapa da rede
MapLibre GL debuxa os tres mapas, sobre teselas vectoriais cortadas do planeta de OpenFreeMap e
servidas desde a propia web (`public/map`: 458 teselas, 7,5 MB, zooms 9 a 14, as letras e as iconas),
e non pasan duns 10 km máis alá da última parada: fóra non hai nada desta rede nin teselas que
debuxar. Ninguén baixa todo iso: abrir o mapa nun teléfono son catro teselas. Ruta, nun teléfono, debuxa a
cidade detrás do seu formulario baixo ao abrir a pestana; nunha pantalla ancha non baixa ningunha ata que se toca o formulario ou hai resposta. As rúas
renóvanse unha vez ao mes, soas (`tools/importTiles.ts`, en `deploy-pages.yml`), e cando se
pida á man; se deixan de renovarse, a revisión dos luns dío aos cincuenta días. Nun
dispositivo sen WebGL2, no sitio do mapa hai un aviso que o di, e as listas din o mesmo. Se o
navegador perde o contexto WebGL e non o devolve en segundo e medio, como fan os móbiles coa app
que se deixa por outra, o mapa constrúese de novo onde estaba; se tamén perde ese, sae o aviso, e ao
volver á páxina téntase outra vez. Ningunha petición do mapa sae desta web, así que ningún
bloqueador a para (rolda 97). Os zooms
deste texto son os de MapLibre. O **estilo é do repositorio**, derivado
do publicado por OpenFreeMap e xerado por `tools/buildMapStyle.ts`: as teselas, os sprites
e os glifos son os seus, as cores son nosas. Están medidas contra o que se debuxa
enriba — as 24 cores de liña quedan a 1,45 ou máis sobre calquera das tres capas de rúa
que cruzan, e ningún rótulo do mapa baixa de 4,5. As decisións e as cifras están en
[`docs/DECIDIDO.md`](docs/DECIDIDO.md).

O mapa leva **os sitios polos que se busca unha parada, co seu nome**, por chanzos para
non enchelo: desde o zoom 13, os hospitais, a estación de tren, a de autobuses, o campus e
as súas escolas, o concello e a Catedral; desde o 14, un pouco máis pequenos, os sete centros
de saúde públicos (coa icona de médico, non a do hospital), os centros comerciais As Termas e
Carrefour, o Anxo Carro e o Pazo Provincial dos Deportes; desde o 15, os seis parques
grandes, os tres museos e 26 servizos públicos: os institutos, os xulgados, a comisaría, as
oficinas con ventá, a biblioteca, a Praza de Abastos, o auditorio, as piscinas e
polideportivos municipais e o cemiterio; desde o 16, as portas da Muralla que trae OSM (Miñá,
San Pedro e Bispo Aguirre) e os outros 15 parques e xardíns con nome. Escollidos e non todos
os que hai: a menos de 300 m dunha parada as teselas teñen 25 parques e prazas, 6 museos e
salas, cada igrexa, 36 centros de ensino e 23 centros deportivos, e a busca atópaos. Tamén desde o 16, **o nome de cada praza enriba dela**, sen icona: as teselas
traen unha praza só como a liña do seu bordo, na capa dos nomes das rúas, e o nome líase
como o da rúa do lado. `tools/importSquares.ts` pide unha vez a OSM as áreas que son prazas
(`place=square`, e as áreas peonís, os aneis peonís e os parques chamados «Praza…»): 32, co
seu centro en `src/data/squares.json`, e o bordo xa non repite o nome. As que en OSM son só
rúas abertas, como Santo Domingo, seguen co nome na rúa. As iconas son as do
sprite de OpenFreeMap; a estación de tren, que en OSM se chama só «Lugo», di «Estación de
tren». Unha icona e o seu nome van xuntos ou non van, e onde se tocan gaña o chanzo de
arriba. As liñas pasan por debaixo deles e os puntos das paradas por riba. Desde o zoom 15
os nomes das paradas buscan un lado que non tape ningún sitio; se non o hai, escríbense
igual e o sitio que taparían apágase ata que hai sitio, como fai un mapa de transporte: o
nome dunha parada vale máis. **Os parques e os xardíns van en verde**, só eles: o bosque
arredor da cidade é o 27 % das teselas e volvía verde o mapa enteiro, e os parques son o
0,8 %. **Os nomes das rúas quedan a calquera zoom**, ao lado dos das paradas: quen achega o mapa
para atopar unha parada busca tamén o nome da rúa onde está.

Debúxanse sempre os dous sentidos de cada liña —a volta, descontinua—, cada un á **dereita
do seu sentido de marcha**, como circulan os buses. Onde varias comparten calzada van **en
paralelo**, cun carril fixo por liña: 2 px a zoom 14, 3 desde o 15, ata catro carrís por
sentido —máis alá compárteno, e o toque sobre o corredor lista todas as que pasan—; por
debaixo do 14 o corredor é unha soa trenza. O desprazamento faino o renderizador en cada
fotograma (`line-offset`). A liña escollida vai sempre polo bordo, coas súas paradas
enriba, e os seus dous sentidos van separados a calquera zoom, tamén onde o resto do feixe
aínda vai nunha soa trenza. Cunha liña escollida, os seus dous sentidos levan **frechas de
sentido** cada 120 px de pantalla, do mesmo trazo e cor que a liña; por debaixo do zoom 13
non se amosan, e con varias liñas escollidas só desde o 16, que é onde os seus carrís xa
se distinguen e unha frecha se lle pode atribuír á súa liña. As paradas son un disco a
8,4:1 sobre o chan nos dous temas: nítidas, e por debaixo da liña que as serve, que é a
forma do mapa.

Os trazados **seguen a rede viaria real**: cada
itinerario está axustado ás rúas no momento de xerar os datos, non interpolado entre
paradas. Corenta e cinco dos corenta e oito sentidos son o itinerario levantado en
OpenStreetMap; **tres constrúense coa ruta que faría un coche** (a 3.2 nos dous sentidos
e a 5.2 cara a Avda. Américas), que se desvía por onde o bus non pasa. Eses tres dino na
ficha da liña, deixando claro que as paradas e as horas seguen a ser as oficiais: o que
é inferido é a forma entre elas.

**O que se toca no mapa abre unha folla desde abaixo, a mesma para todo.** Unha parada, a
súa: o nome, o código, as próximas saídas —ou, se xa non queda ningunha, cal é a
seguinte, como no taboleiro—, o taboleiro enteiro. Unha liña, «Liñas por
aquí»: as que pasan onde tocaches, a máis próxima ao dedo primeiro, cunha frase que di que
é a lista; escoller unha pecha a folla, debúxaa por riba das outras e encádraa enteira,
coma desde «Liñas e capas», e a frecha abre a súa páxina. O que se
tocou sobe por riba da folla cando quedaría debaixo, para que o anel da parada se vexa, e
mentres hai folla o zoom apártase. Un bus tocado abre o
seu globo e pecha a folla que houbese: **unha cousa aberta de cada vez**.

Desde a folla dunha parada podes deixar no mapa **só as liñas que pasan por aí** — as
que paran nese poste e as que pasan a menos de 400 m a pé. A pregunta é da parada, así
que se fai desde a parada. Redúcelle a lista a algo máis pequeno nas 429
paradas: catro liñas das 24 en As Termas, dúas en Nadela, dezaoito en Rda. Muralla 56,
que é o máis concorrido que hai en Lugo.

**A túa posición segue ao teu móbil** (`watchPosition`), non queda onde estabas ao premer,
e o botón é un interruptor: prémelo outra vez e apaga o GPS.

O punto leva **un círculo do tamaño da precisión que informa o propio arreglo**. Un punto
só afirma «estás aquí» coa mesma seguridade viñese do GPS na rúa ou do wifi dentro dun
edificio, onde pode errar centos de metros: a mesma clase de afirmación que esta app se
nega a facer coas horas. E o mapa centra no primeiro arreglo e despois queda onde o
deixes —un que se recentra cada poucos segundos non se pode mover, e movelo é como miras
a parada á que vas—, agás cando o punto se ía saír da vista. O mapa do traxecto é a excepción:
segue contigo no medio ata que o moves ([«Vou nesta»](#vou-nesta-a-pantalla-para-a-viaxe)).

**E cara a onde miras.** Nun teléfono con compás, o punto leva un abano que xira coa
brúxula: di que lado da rúa tes diante antes de dar un paso, que o punto só non dicía. O
compás só se le mentres o mapa está na pantalla; no iPhone, Safari pide permiso no mesmo
toque que a posición, e sen compás ou sen permiso o punto vai só.

**O mapa da rede xira.** Con dous dedos, co botón dereito ou con Maiúsculas e as frechas;
inclinar, non: un mapa inclinado dunha cidade pequena lese peor, e separar dous dedos
inclinábao sen querer. Xirado, aparece un **compás** debaixo do zoom: a agulla, co norte
na cor de acento, di onde queda o norte, e tocala volve o norte arriba e marcha. Co norte
arriba non hai compás, porque non ten nada que dicir. E nun teléfono con compás, **un
segundo toque en «A miña localización» xira o mapa contigo**: o que tes diante vai
arriba, como ves a rúa, e o botón leva entón unha frecha; un terceiro toque deixa de
seguirte. Xirar o mapa coa man ou tocar o compás devólvenlle o norte á man. Os nomes das
paradas seguen dereitos xire como xire, e o abano do punto sinala cara a onde miras tamén
no mapa xirado. **O mapa da ruta xira igual** e achégase coa roda do rato; só o pequeno de
preto de ti queda co norte arriba.

**E vai contigo ata que o moves.** Ao seguirte, o mapa queda centrado en ti a cada posición; un arrastre, unha
liña ou unha parada escollidas sóltano, e queda onde o deixes. O botón volve levalo a ti. Con outra pestana á
vista, o mapa non le o GPS nin o compás.

**Os nomes das paradas non se pisan.** Desde o zoom 15 escríbense á dereita do punto, á
esquerda, enriba ou debaixo, onde non tapen outro nome, outra parada nin a túa posición; o
que non colle non se escribe. **No mapa da rede, ao 15 só levan nome as paradas de tres
liñas ou máis**, 162 das 429; as outras 267 quedan en punto ata o 16, e ningún nome as tapa.
Cun nome en cada parada, nos corredores os nomes tapaban todo o demais. Cunha liña escollida
van todas desde o 15. Van a 12 px e peso 500, na segunda tinta da app: 7,7:1 sobre o seu
halo de noite e 11,1:1 de día. E **tocar un nome é tocar a súa
parada**, con 8 px de marxe para o dedo: no mapa da rede abre a súa folla, no pequeno o seu
taboleiro. O nome é o máis grande que di que parada é un punto. **O mapa da ruta tamén os
escribe**, desde o mesmo zoom: primeiro onde se sube e onde se baixa, despois as paradas
polas que pasa, e ningún debaixo dun pin; tocalo abre o taboleiro desa parada.

Se xa deixaches que a app te localice, **o mapa ábrese sobre ti**, coas liñas que tes
preto. Aberto desde «Ver no mapa» dunha parada, en cambio, o mapa queda nesa parada: é o
que pediches.

**A parada escollida é un anel de tinta** arredor do fondo, a tinta que na app quere dicir
«escollido», e o azul do mapa é só o punto da túa posición.

O punto da túa posición é **información, non un botón**: vai por riba de todo o que debuxa
o mapa, nomes incluídos, e non colle ningún toque.

**Un dedo non é un punteiro.** Nun ecrán táctil cada parada responde ata 12 px alén do
seu bordo: a zoom 15, ata 21 px do seu centro, e a escollida ata 23; unha liña responde a
20 px da súa raia, co dedo ou co rato. Medido tocando arredor da parada escollida: a 12,
14, 18 e 21 px ábrese a parada; a 25, as liñas. Se o toque cae ao alcance de dúas
paradas ábrese a máis próxima ao dedo, non a debuxada de última, e o nome que o dedo abre
enriba dunha parada non lle colle o toque: só o fai onde hai rato.

O filtro **"preto de min"** amosa todas as liñas a menos de 750 m, cun panel lateral que
lista cada unha coa distancia á súa parada máis próxima.

As paradas son unha capa do estilo, debuxada na GPU, e non todas á vez: afastado gañan o
sitio as máis servidas, e ningunha se pinta a menos de 24 px doutra que xa está, así que a
vista de cidade é un reparto uniforme que se enche ao achegarse; cunha liña escollida
están todas as súas, e desde o zoom 15 as 429, cos nomes pintados nun lenzo propio en lugar de 429 nodos
DOM. As capas fanse unha vez por estilo e despois só cambian os seus datos.

Os vehículos que se ven proveñen do cadro horario: unha expedición que xa saíu e aínda
non rematou sitúase sobre o trazado onde debería ir. As dúas direccións dunha liña son
o mesmo bus dando a volta, así que cando o cadro xa o ten saíndo de volta, o marcador da
ida retírase nese minuto. O globo de cada un dío explicitamente; non son posicións medidas.

Por iso **empezan apagados**. Un bus que se move sobre un mapa lese como un bus seguido,
diga o que diga un globo que só se abre ao tocalo. Acéndense en «Capas visibles», e mentres
se ven o propio mapa di enriba «~ Posición dos buses estimada polo horario, non en
directo», cun botón para apagalos de novo. A conta do panel tampouco di «en servizo», senón
«buses en ruta segundo o horario».

### Planificador de traxectos
Compara a liña directa contra os transbordos posibles e devolve **o que chega antes**.
Considera varias paradas de saída e chegada próximas, porque camiñar dous minutos ata
unha parada mellor comunicada adoita compensar.

Tres modos: **saír agora**, **saír ás** e **chegar antes das**. O terceiro devolve a saída
máis tardía que aínda chega a tempo, que é a pregunta real antes dunha cita no HULA ou
dunha clase no Campus. Cos paseos xa medidos: un paseo máis longo ata a parada é saír antes
e non un bus perdido, coa mesma marxe no poste ca en calquera outra resposta, e un paseo
final que pasa da hora pedida volve preguntar por unha anterior. Ao redor da medianoite a
hora é a que é: para as 00:30 sáese ás 23:50.

**Só pregunta «Calcular ruta».** Un extremo que chega —unha suxestión, un destino rápido,
unha das últimas rutas, a túa localización, un sitio do buscador ou «Como chegar
aquí»— só enche o seu campo; tamén pregunta a tecla de ir do teclado no destino. Calculada
ao momento, a resposta saía antes de que estivese posto o outro extremo, e había que volver
atrás para cambialo. O formulario abre coa túa última ruta, ou baleiro se aínda non fixeches
ningunha: antes abría sempre en Fonte dos Ranchos → HULA, un exemplo igual para todos, e nun
ordenador calculábao ao lado.

**A hora móvese desde a resposta.** Con «saír ás» ou «chegar antes das», enriba da resposta
van a hora pedida e «−15 min» e «+15 min»: cada toque volve preguntar con esa hora e a
resposta cambia alí mesmo, sen volver ao formulario.

**Unha hora que xa pasou é a de mañá.** Ás 21:00, «chegar antes das 08:30» é a mañá
seguinte: a resposta sae do cadro dese día —un venres á noite, o do sábado—, só con buses
que circulan ese día, e dío, «mañá». Dentro da última hora aínda é hoxe, que é o que queda no campo cando se abre e se
pregunta un pouco despois. «Vou nesta» só se ofrece para unha viaxe de hoxe.

**Pasado o último bus, a resposta é doutro día, e dío.** A opción sae do cadro do día en
que a liña volve circular —sábado, domingo ou festivo teñen o seu— e leva o día diante da
hora: «mañá 07:08 → ~07:30», ou «o martes» se no medio hai un fin de semana ou un festivo
como o San Froilán.

**E ir andando esa mesma noite vai diante do bus de mañá.** O día dun bus cóntase desde a
pregunta, non desde o final do paseo: un paseo ata a parada que remata pasada a medianoite
non fai «en servizo» o primeiro bus do día seguinte.

**«Usar a miña localización» sen permiso dío e non calcula**, igual que a pantalla de
paradas se nega a inventar unha posición que o móbil non deu.

**Nun teléfono, Ruta é unha folla sobre o mapa da cidade, e a folla é o formulario enteiro**:
non hai outro detrás. A hora («Saír agora», cun reloxo) e os destinos rápidos nunha fila, «Desde», «A onde vas?» e
as dúas últimas rutas (o resto, a un toque), ao alcance do polgar; con algo de destino, tamén «Calcular ruta». As
suxestións saen enriba do campo, a mellor a carón del, porque debaixo está o teclado. A hora
cámbiase sen que a folla medre nin o mapa encolla: o seu botón, o primeiro da fila, troca os
destinos rápidos por «Saír agora», «Saír ás» e «Chegar antes», e a hora abre o reloxo do
propio teléfono. Ruta non leva lupa: o campo do destino xa busca rúas, sitios e paradas. O
mapa constrúese en canto se pinta a pestana, unha vez, e queda como estaba ao ir a outra pestana ou
tras unha resposta; nunca se constrúe mentres se escribe nun campo. O LCP da carga en frío de `/ruta/`,
a CPU 4×, é de 1.208 ms de mediana en catro.

**Un sitio sen nome, no mapa.** Arrastrar o mapa, tocalo ou mantelo premido pon un alfinete
fixo no medio, co mapa movéndose debaixo, e «Ir aquí» e «Saír de aquí» abaixo, xuntos e do
mesmo tamaño; tamén o botón «Escoller no mapa», e as frechas do teclado. Tocar unha parada
abre unha tarxeta co seu nome, as súas liñas e os mesmos dous botóns. «Ir aquí» ou «Saír de
aquí» levan ese punto mesmo, non o portal máis próximo: nunha grella
de 200 m sobre a cidade servida, o portal máis próximo quedaba a 52 m na mediana e a 316 m no
percentil 99, e 8 de 709 nomes de portal buscados levaban a outra parte. O punto chámase polo
portal: o seu nome a menos de 40 m, «Preto de …» ata 250 m, e «Punto no mapa» máis lonxe. O
nome sae no dispositivo; a ligazón e as últimas rutas levan as coordenadas, a cinco
decimais (`?a=geo:43.01172,-7.55561`), e un punto a máis de 3 km de calquera parada non se acepta.

**Calquera rúa ou sitio con nome, non só as paradas.** Ruta atopa as 798 rúas da rede
peonil, e 2.179 sitios a menos dun paseo de 1,5 km dunha parada:
aldeas e lugares, farmacias, igrexas, colexios, bancos, oficinas, supermercados,
restaurantes, tendas. Antes atopaba as paradas e 28 sitios escritos a man, e «Rúa do Teatro»
ou «Cines Cristal» quedaban sen resposta; nas liñas rurais, a xente sabe o nome da súa
aldea, non o dunha rúa. Os sitios do mesmo nome levan a parada máis próxima, que é onde
deixa o bus: «Gadis (Fonte dos Ranchos 29-30)». Unha palabra pode ir enteira ou non,
«Cines Cristal» é «Cine Cristal».

**E co número do portal.** «Rúa da Raíña 12», «raíña 12» ou «12 raíña» van a ese portal, non
ao medio da rúa, que nunha rúa longa queda a máis dun quilómetro. Son os 18.097 portais con
número de 1.020 rúas do municipio que publica a Dirección General del Catastro (a súa
descarga do 21 de agosto de 2026; OpenStreetMap ten número en só o 16 % deles). Se a rúa
non ten ese número, vai ao máis próximo do mesmo lado e dío: «Non hai o 4: o máis preto do
mesmo lado». Cada rúa leva o nome que lle dá a rede peonil cando os seus portais están ao
longo dela (556 das 1.025 do Catastro); as outras, o do Catastro, sen maiúsculas e coas
abreviaturas desfeitas, e un lugar con nome repetido en varias parroquias leva a parroquia:
«A Estrada (Coeo)». Os portais son un ficheiro á parte, 128 KB en gzip, que se pide só
cando unha busca nomea unha rúa e un número; despois queda no móbil, como o resto, para
cando non hai rede. Ruta resólveo na páxina e pásallo ao seu worker, que non garda outra
copia. Das 429 paradas, a metade ten un portal a uns 19 m ou menos.

**O que xa usaches, primeiro.** No buscador e nos campos de Ruta, o que casa co
escrito e xa usaches sobe ao principio, co reloxo de «Vistas hai pouco» e «No teu historial»
no seu nome: as paradas gardadas e as vistas hai pouco, e as orixes e os destinos das últimas
rutas. «ranchos» son tres postes de Fonte dos Ranchos, e o de todos os días vai primeiro; un
portal xa pedido, «Rúa da Raíña, 12», volve en «raíña», sen o número. Non engade nada que non
case nin pasa por riba do escrito enteiro: «Fonte dos Ranchos» segue sendo o sitio dese nome.
Non garda nada novo: le as listas que o móbil xa tiña, e cada unha bórrase como sempre (a
estrela, e «Borrar» nas paradas vistas e nas rutas).

Cada sitio vén da fonte que mellor o garda, e non só de OpenStreetMap: dos 1.473 comercios
que tiña OSM a un paseo dunha parada, 366 levaban sen tocarse dende antes de 2023, e un
banco entre eles pechara había anos.

- **As farmacias, os centros de saúde e os hospitais, do SERGAS**, que os lista todos. Unha
  farmacia que OSM ten e o SERGAS non, non está (dúas); unha que o SERGAS ten e OSM non,
  engádese (oito); e unha que OSM nomea por un titular que o SERGAS xa non ten alí chámase
  «Farmacia» (dúas).
- **Os colexios, do rexistro da Xunta**, co seu nome oficial e o seu punto: 43, entre eles
  os que OSM non tiña, como a EOI, o Conservatorio de Danza ou as escolas de música.
- **As sucursais das cadeas, do buscador de oficinas de cada marca**, que recolle
  [AllThePlaces](https://www.alltheplaces.xyz/) cada semana: 143. Onde a marca pon os seus
  puntos sobre os de OSM, os seus mandan: o banco pechado estaba a 116 m da súa oficina de
  agora. Unha sucursal que a marca non lista quítase, salvo que alguén a comprobase no
  sitio en OSM nos últimos 18 meses.
- **O resto, de OSM**: aldeas, igrexas, parques e as tendas e bares dun só dono.

Comprobado sitio a sitio. Os 1.336 comercios, bares e oficinas que só avalaba OSM
buscáronse un a un en Google Maps en novembro de 2026, polo seu nome e no seu punto, e 304
xa non estaban: 83 pechados, 108 noutro sitio, 90 que non aparecen e 23 que agora se chaman
doutro xeito. Quitáronse, e con eles unha tenda de audífonos que a mostra do REGCESS atopou
pechada. Só se garda o veredicto, en `data/places-checked.json`, nunca
nada do que amosa Google; e caduca se alguén edita ese sitio en OSM despois, porque entón
hai unha conta máis nova del. A confianza de cada fonte, medida así:

| Fonte | Estaba onde di |
| :--- | :--- |
| OSM só, sen tocar dende antes de 2023 | 30 % (52 de 172) |
| OSM só, tocado dende 2023 | 69 % (189 de 275) |
| OSM e Overture á vez | 83 % (526 de 635) |
| OSM comprobado no sitio nos últimos 18 meses | 87 % (221 de 254); os 30 que Google non ten quedan |
| O buscador de cada cadea (AllThePlaces), mostra | 17 de 20 |
| As farmacias de OSM que lista o SERGAS, mostra | 13 de 14 |
| O rexistro sanitario REGCESS, mostra | 11 de 12; o que fallaba, pechado, quitouse |
| As listas do SERGAS e da Xunta, mostra | 13 de 14; o outro, Google non o ten |
| O que non pecha (igrexas, parques, museos), mostra | 11 de 13; os outros dous, capelas vellas que Google non ten |

Coas taxas medidas, e supoñendo que Google acerta en 97 de cada 100 que dá por abertos,
sae un 96 % de sitios que están e onde din. É unha estimación, non unha medida: Google non é
a verdade, só a lista de comercios máis completa e máis nova que hai, e tamén tarda en
quitar os pechados e non ten algún que si está (unha Ousá que OSM engadiu en agosto de
2026). A conta enteira, na rolda 82 do rexistro.

Todo vai dentro da app, polo que funciona sen conexión e o que se escribe non sae a ningún
buscador de fóra. Un sitio que ningunha fonte ten non se atopa, e chega coa seguinte
importación se alguén o engade a OSM (`pnpm run data:places`, á man). Coas rúas e os
sitios, a primeira carga é de ~200 KB en brotli; sen eles, ~165 KB (táboa de máis abaixo).

**Unha parada como destino, dun toque.** «Como chegar aquí», no taboleiro dunha parada e
na súa folla do mapa, abre Ruta con esa parada de destino e a orixe que houbese, lista para
«Calcular ruta», como un lugar escollido no buscador.

**Unha resposta compártese como pregunta.** Baixo o paso a paso, «Compartir esta ruta»
(nun ordenador, «Copiar a ligazón») dá `?de=…&a=…` na ligazón da pestana, con `saida=` ou
`chegada=` se se pediu unha hora: quen a abre ve a resposta calculada co seu reloxo, non a
captura dunha hora xa pasada. Desde «a miña localización» a ligazón leva só o destino: esa
orixe é unha posición, non vai en ningunha ligazón, e quen a abre pon a súa.

**«Como chegar en bus» desde calquera páxina.** `?a=…` só (con `saida=` ou `chegada=` se
se quere) abre Ruta con ese destino e a orixe baleira: unha festa, un comercio ou o propio
Concello poden ligar `…/ruta/?a=Pazo de Feiras&chegada=20:00`, e cada quen calcula desde
onde está, escribíndoo ou coa súa localización. Non se pide a posición sen que se prema; ata
que hai orixe, a columna da resposta di que falta.

Non devolve unha soa resposta: amosa as **opcións distintas** de facer o traxecto,
agrupadas por combinación de liñas e ordenadas pola hora á que chegas, a que di cada fila:
co paseo medido en canto está calculado. Ensínanse as catro mellores, menos as dun bus que
o paseo medido xa non alcanza: esas saen da lista, e se é a resposta aberta dío con
palabras, «A pé non chegas a tempo a este bus». O resumo leva os dous prezos, co reconto
de billetes —«2 billetes 1,28 € · 0,45 € con tarxeta»—: co billete ordinario cada bus
paga o seu, e coa Tarxeta Cidadá o transbordo vai incluído.

**A resposta, no móbil, é unha folla sobre o mapa do traxecto**: «Paso a paso» sóbea e «Ver
o mapa» báixaa, e ao pé van «Vou nesta» e, pequena, a ligazón para compartir. Enriba, a
pregunta respondida e «Cambiar orixe ou destino», que volve á folla dos campos; para volver á
resposta están «Calcular ruta» e o atrás. Nun ordenador o mapa é unha tarxeta, e o
botón da esquina dálle toda a pantalla, co traxecto encadrado de novo; o xesto de volver
ou Escape devolven a tarxeta antes de saír da resposta. Leva **«A miña localización»**, para
saber onde estás respecto do traxecto: o mapa queda centrado en ti ata que o moves, e premer outra
vez, ou tocar o teu punto, vólveo centrar. **Tocar unha parada**
—o seu punto, o seu nome ou o pin onde se sube— abre o seu taboleiro, e no paso a paso
tamén se abren as paradas polas que pasa o bus, non só a de subida e a de baixada. Desde
ese taboleiro, ou desde a páxina dunha liña aberta no traxecto, **o botón de volver di
«Volver ao resultado» e volve á resposta**, no sitio onde a deixaches. O mesmo desde o mapa
da rede: «Volver ao mapa».

**Ir andando é sempre unha das opcións.** Lugo crúzase a pé nunha hora, así que un
itinerario de 90 minutos con dous transbordos é peor que camiñar, e a aplicación dío en
vez de agochalo. Nunha mostra de 40 traxectos urbanos, en 18 a mellor resposta é ir a pé.

O radio de busca de parada é de **2 km**: medido sobre esa mesma mostra, a mediana deixa
de mellorar máis alá de 1,2 km e a media segue baixando ata os 2 km (40 → 37 min), onde
se aplana. Ningunha proposta pode ser absurda porque unha parada só se considera se
camiñar ata ela leva menos que camiñar todo o traxecto.

**Os tramos a pé van polas beirarrúas reais, e calcúlanse neste móbil.** A aplicación
leva dentro a rede peonil de Lugo — 21.175 cruces e 29.614 arestas levantadas de
OpenStreetMap — e resolve cada camiño cun A\* en menos dun milisegundo
(`src/utils/walkRouter.ts`). Nin conexión nin terceiros.

O camiño debúxase sempre e sen pedir permiso: nada sae do móbil.

**Canto se rodea de verdade**, medido co enrutador contra a liña recta. Depende de sobre
que se mida, así que van as dúas:

| | mediana | p90 | peor |
| :--- | ---: | ---: | ---: |
| 260 pares: cada parada e a máis próxima | ×1,43 | ×5,10 | ×32,96 |
| 1.022 tramos a pé de plans reais (setembro de 2026) | ×1,36 | ×2,12 | |

A segunda é a que importa, porque é a poboación á que se lle aplica a estimación: ti ata a
túa primeira parada, os transbordos, e a última parada ata onde vas. Aí a constante de
1,35 (`src/utils/places.ts`) queda **na mediana**.

O que ningunha constante colle é a cola: **×32,96 no peor caso**, dous postes a poucas
decenas de metros cun quilómetro de camiño entre eles porque hai unha vía polo medio. Por
iso os tramos a pé non dependen dunha.

Cando **non hai camiño peonil**, a opción de ir andando retírase en vez de quedar cunha
estimación. Un extremo que cae nun anaco de rede que OSM deixa solto (un carreiro nun
patio, o apartadoiro dunha parada da N-VI) camiña en recta ata a rede principal se a ten a
menos de 150 m. Máis alá non: un muíño ao fondo dunha pista, a 384 m de prados, queda sen
camiño en vez de levar unha liña recta por eles. Antes calquera anaco solto deixaba sen
camiño, e eran 9 paradas e 16 sitios sen camiño ata a súa parada máis próxima, o Museo
Provincial entre eles: o plan quedaba coa liña recta e sen cobrar a subida.

**Substituír algo é afirmar que o teu é igual de bo, así que se comproba.**
`pnpm run compare:walk` colle 40 traxectos reais e pregúntallos aos dous enrutadores, ao
noso e ao público de FOSSGIS (OSRM). Última medición: mediana **−1,2%**, p10 −5,9%, p90
+0,5%, e **39 dos 40 dentro do 10%**, os 40 dentro do 25%.

O signo importa e é honesto dicilo: os nosos camiños son sistematicamente un chisco máis
curtos. O noso perfil admite `track`, que é o que fai falta para chegar ás parroquias —
Bóveda, Muxa, Nadela — e o de OSRM penalízao. A maior discrepancia, −15,6%, é xustamente
un traxecto rural (Barbaín → Avda. Madrid). Se algún día hai que apertar iso, o mando
está en `STEPS_SPEED_FACTOR` (`src/utils/walkRouter.ts`) e nos tipos de vía de
`tools/importWalkNetwork.ts`.

Non está en CI nin no `pnpm test`: bate contra un servidor alleo, á súa cadencia dunha
petición por segundo, e cachea para que repetilo non custe nada.

**E cobra a costa.** OpenStreetMap non leva altitude, e nunha cidade co Miño abaixo e unha
vila amurallada arriba esa é boa parte da diferenza entre subir e baixar pola mesma rúa.
Cada un dos 21.175 cruces leva a súa altura, tomada do **MDT05 do IGN**, o modelo do
terreo español a paso de 5 m levantado con LiDAR aéreo do PNOA.

A regra é a de Naismith: un minuto por cada dez metros de subida, enriba do que xa custa a
distancia. A baixada é de balde. Medido entre os mesmos dous puntos e nos dous sentidos:

| | subindo | baixando |
| :--- | ---: | ---: |
| Ponte Romana → Praza Maior | 31 min | 23 min |
| A Ponte → Catedral | 25 min | 18 min |
| Campus USC → Rda. Muralla 56 | 39 min | 36 min |

**E o que se cobra é a subida da rúa, non a resta dos seus extremos**, que le como chá
unha rúa que sobe e volve baixar entre dous cruces. Medido contra
o modelo de 5 m nas 29.614 arestas, co perfil que garda a app: 41.855 m de ascenso polos
extremos fronte a 49.790 m polo perfil, un 19 % máis, e **3.119 arestas agochan algo de
subida e 292 agochan dez metros ou máis, que é un minuto enteiro**. É unha cola, e son as
arestas longas: a peor son 1.941 m de estrada rural cos dous extremos ao mesmo nivel e 78 m
de desnivel polo medio.

Así que o build percorre o perfil de cada rúa a 5 m e garda o que sobe en cada sentido.
Ignóranse os ascensos de menos de 2 m: as alturas están en metros enteiros, e sumar cada
osciliación ao longo de medio millón de mostras converte o ruído en 68.076 m de ascenso —
27 m por quilómetro, que non é esta cidade. Con 3 m baixa a 42.112, case a resta dos
extremos; con 5 m, a 33.159, por debaixo dela. Medido o 1 de novembro de 2026 sobre as
mesmas teselas.

Un efecto secundario que é o correcto: **o camiño máis barato para subir non é sempre o
mesmo que para baixar.** O enrutador colle unha rúa máis longa e máis suave para subir,
que é o que fai unha persoa. Da Ponte Romana á Praza Maior son 1.664 m subindo e 1.653 m
baixando.

Todo iso vai no mesmo ficheiro que o grafo, codificado en diferenzas: 21.175 alturas e
29.614 pares de ascensos por 36 KB, e 17.141 arestas son chás de verdade nos dous sentidos.

Amosa tamén **canto custa o traxecto** cos dous títulos, aplicando a regra dos 75 minutos:
un transbordo dentro da ventá vai incluído coa Tarxeta Cidadá, e co billete ordinario
nunca. Cada prezo di por que é o que é: baixo o ordinario, «2 billetes, un en cada bus»;
baixo o da tarxeta, que o transbordo vai incluído ou, se o último bus sae máis de 75
minutos despois do primeiro, cantas viaxes se pagan. A espera nas paradas, que é tempo e
non diñeiro, vai fóra do custo, onde se di de onde saen as horas.

### «Vou nesta»: a pantalla para a viaxe
Ao pé do resultado hai un botón que converte o plan nunha pantalla para mirar de
esguello, cunha man, co bus en marcha. Nun teléfono o mapa enche a pantalla e o resto vai
nunha folla abaixo, a man; primeiro, o que importa: **en que parada baixas,
cantas faltan e cantos minutos**. As paradas cóntanse contra o GPS do móbil sobre a lista
do plan — unha parada dáse por pasada cando estiveches a menos de 60 m dela, e unha vez
pasada non volve atrás —, e os minutos son os do cadro horario, coa etiqueta de sempre.
Nada nesa pantalla afirma onde está o bus, porque ninguén o publica.

Entra por botón e non por deducción: un bus parado nun semáforo e un paseo vivo son
iguais para un GPS. O botón está sempre; nun teléfono, ao pé da folla da resposta, e nun ordenador o que
cambia é onde: nos dez minutos antes do primeiro bus pasa ao principio da resposta, a tamaño
de titular, e pasada a hora impresa volve ao seu sitio porque o plan xa é vello. Se déchelle a túa posición ao planificador,
esa posición só pode baixalo —«non estás no poste»—, nunca subilo: é unha lectura única,
igual tomada na casa. Se pasan tres minutos da hora de subida sen que o móbil te vise pasar
ningunha parada, pregunta se o colliches —**«Colliches o 1.1 das 07:15?»**—. «Non» le do cadro a seguinte saída
desa liña nese poste — non recalcula nada desde unha posición en movemento — e, cando
non queda ningunha, di que era a última en vez de imprimir a primeira de mañá.

O aviso de baixada é o mesmo do taboleiro (`stopAlarm.ts`): unha soa vixilancia de
posición para toda a app, un só radio de 300 m, un só permiso. Cos transbordos, a
pantalla pasa á seguinte liña ao chegar á parada de cambio e remata co tramo a pé ata a
porta. O mapa encadra o tramo que estás a facer —o resto do plan queda tenue— e leva a
túa posición enriba, que é a única medición que hai; ao baixar, encadra o paseo final
polas rúas reais.

**O mapa pode ir contigo.** Tocar o teu punto, ou o botón de localizarse, deixa o mapa centrado en ti a cada
posición nova, máis ou menos unha por segundo: a que dá o móbil, que unha páxina web non pode pedir máis
a miúdo. Movelo coa man sóltao, e queda onde o deixes. **«Parada actual»**, na barra de abaixo, leva o
mapa e a lista á parada que toca: a de subir mentres agardas, a seguinte cando xa vas no bus.

**Pechar o navegador non remata a viaxe.** Gárdase no aparello, e a app ábrese nela mentres dure. Bórrase ao
premer «Saír da viaxe» e, se ninguén a preme, a primeira vez que se abra a app pasada unha hora da
chegada que di o cadro: que non quede un rexistro de onde fuches. Antes ía coa pestana, e pechar o navegador no
bus perdíaa sen volta, porque o planificador non ofrece un bus que xa saíu.

Un móbil bloqueado deixa de recibir posicións, así que a pantalla ten un interruptor,
**apagado por defecto**, para manterse acesa durante a viaxe; di debaixo que gasta máis
batería, e non aparece onde o navegador non o permite (Safari anterior á 16.4). Non pide
permiso nin garda nada: o navegador sóltao só en canto a pestana deixa de verse, e a app
volve pedilo ao volver.

As paradas cóntanse **en orde**: a seguinte que teñas a menos de 60 m, non a máis afastada.
Seis dos 48 sentidos van e volven pola mesma avenida — na 4.1 a parada 20 e a 29 están a
38 m —, e contar a máis afastada tacharía nove de golpe.

### Liñas e horarios
Ficha de cada liña co seu percorrido en ambos sentidos, cadro horario por tipo de día
(laborables / sábados / domingos e festivos) e tempo de paso estimado en cada parada. O
cadro abre no tipo de día de hoxe e os outros dous están a un toque: un venres á noite a
pregunta adoita ser o luns. Noutro día, as paradas levan a hora sen «en X
min» nin o bus que o horario pon agora. O dato «Horario hoxe» é sempre o de **hoxe**, lido
das expedicións de hoxe.

**Nun teléfono, a ficha vai por partes**: o nome e o sentido enriba, e debaixo «Paradas»,
«Saídas» ou «Información», que abre nas paradas coas súas horas. Nunha soa columna, a primeira
parada quedaba entre 1.140 e 1.560 px, dúas pantallas abaixo; agora, entre 625 e 673 nun móbil de
390 × 844 (medido en cinco liñas). Tocar unha saída leva ás paradas desa expedición, e tocar a
expedición amosada, entre as súas frechas, volve ás saídas, na súa. O aviso de buslugo.com
segue á vista en calquera das tres. Nun ordenador vai todo seguido, coma sempre.

**A lista fíltrase por cando circula a liña, polo tipo, por preto e por avisos.** «Hoxe» deixa
as que teñen servizo no día (16 das 24 un domingo); «Agora», as que teñen un bus na rúa
**segundo o horario**, que nunca é unha posición medida (10 un domingo ás 10:30, ningunha un
luns ás 23:45, e entón a lista leva a «Hoxe» e di cando sae o primeiro, se non o di xa a faixa de
noite de enriba). «Preto de min» pide a
ubicación no toque, deixa as liñas cunha parada a menos de 400 m e ordénaas pola máis próxima,
coa distancia a pé estimada e o nome da parada; a ubicación non sae do teléfono. «Con avisos»
deixa as que nomea un aviso de buslugo.com en vigor; a nota fixa sobre a cabeceira da Muralla non é
un aviso e non conta. Combínanse, e cada opción leva cantas liñas deixaría co resto escollido.

**Aberta desde unha parada, a ficha marca esa parada.** Desde o taboleiro, a folla do mapa,
unha liña gardada da portada ou un tramo de Ruta, o percorrido abre no sentido que sube
nela e a súa fila leva «A túa parada»: cun sentido de 23 paradas na mediana dos 48, e de
ata 47, a hora da expedición que se amosa nese poste lese sen buscalo. O cadro horario
tamén se le nela: o seu título di **«Pasos por» e o nome da parada**, no canto de «Saídas desde» e o da cabeceira, e
hoxe abre no próximo bus que chega a ela, non no que está na estrada. Ese podía ter pasado
xa: nun laborable ás 07:10, ás 12:30 e ás 20:45, en 637 dos 3264 casos (cada sentido de
cada liña en cada parada que non é a primeira nin a última). Se o aviso de buslugo.com deixa
esa parada para esa liña, o cadro dío. Desde a lista de liñas ou o buscador, non hai
ningunha marcada.

**«Ver onde está o bus, segundo o horario».** Hoxe, cando o horario pon buses na estrada,
un botón sobre o percorrido leva á fila que marca «o bus estaría chegando aquí» e pásalle o
foco, así que tamén se usa co teclado e co lector de pantalla. Se nese sentido non vai ningún
e no outro si, o botón dío e cambia de sentido no mesmo toque. Nun laborable, de cinco en cinco
minutos, das 3237 veces que unha liña de dous sentidos ten un bus na estrada, en 2924 vai só
nun, e en 1404 non vai no que se abre. Con varios
buses, cada toque vai ao seguinte («1 de 2»). Aberta desde unha parada, o primeiro é o que
vén cara a ela, e despois os de máis atrás; os que xa a pasaron, ao final. No selector de
sentido, un bus pequeno marca os que levan un agora, tamén segundo o horario. Non é unha
posición medida: é a mesma marca que a lista xa levaba, calculada do cadro.

Baixo o nome, que o operador forma coas dúas cabeceiras, vai **por onde pasa**: as catro
zonas con máis paradas da liña, na orde do percorrido («Pasa por Campus USC · A Milagrosa ·
Garabolos · O Ceao» na 1.1, que o Concello chama «Campus – Fingoi – O Ceao»).
Son as zonas do conxunto de datos, non nomes do Concello, e o buscador de liñas atopa
tamén por elas: «Fingoi» non está no nome de ningunha das liñas que o serven. A ficha
comparte o seu enderezo (`/linhas/1.4/`, [abaixo](#nun-aloxamento-estático-github-pages)) como
o taboleiro a súa ligazón (`?parada=`): nun teléfono, co panel de compartir do propio
sistema; noutro sitio, copiándoa. Cando ía polo número, a ligazón dunha das tres variantes
do 11 abría o 11.

### Códigos QR das marquesiñas
Escaneo pola cámara usando `BarcodeDetector`, a API nativa do navegador (dispoñible en
Chromium; noutros navegadores queda a entrada manual do código). Acepta tanto o código
impreso no poste como a URL completa que codifica o QR.

Tamén se resolven parámetros na URL: `?parada=…`, `?stop=…`, `?ps=…`, `?qr=…`; e
`?de=…&a=…`, a pregunta de Ruta, ou `?a=…` só, o seu destino (no [planificador](#planificador-de-traxectos)).

A quen chega escaneando o poste —e só a esa persoa— amósaselle tamén **o que di a páxina
do operador para esa parada**, que é a mesma que abriría o código. En calquera outro sitio
serían dúas listas de minutos que se contradín sen que ninguén poida dicir cal manda; ao pé
do poste é o que a pegatina prometía. Desde novembro de 2026 a páxina non responde e o bloque non sae.

### Avisos, e tarifas por separado
Dúas pantallas, porque son dúas preguntas feitas en momentos distintos: «afectoulle algo ao
meu bus» pregúntase de pé nunha parada, e «canto custa o bono» lese unha vez e recórdase.

**Avisos** (`/avisos`) trae os avisos de servizo de buslugo.com, e por separado —sen contar
para o distintivo da navegación— os **cortes e desvíos que anuncia o Concello**: as notas
de prensa da última semana, da lista enteira, cuxo titular anuncia un corte, un desvío ou unha
restrición do tráfico, ou que din nunha frase que algo cambia nos buses urbanos. De 473 notas en
seis meses (maio a novembro de 2026), o que lle valía a quen viaxa saíu con seis etiquetas, e
pola de *Tráfico* só se vía unha; así entran tres, e ningunha de máis. Unha nota de prensa
municipal non é unha incidencia do servizo.
Ademais, os avisos estruturais escritos neste proxecto, cada un coa súa data de revisión.
Revísanse cada mes contra as súas fontes: «Check the sources» falla o luns en que a última
revisión pasa das cinco semanas, e a pantalla avisa a quen le cando pasa dos dous meses.
Queda un, a cabeceira das liñas 7, 8, 9 e 12 no casco histórico, revisado o 28 de decembro
de 2026.

Cando buslugo.com escribe un aviso liña a liña na súa portada —o do San Froilán de 2026
chegou así, e a campá só dicía «Cambios en las líneas por San Froilán»—, a app le esa
páxina, que xa descargaba, e reparte o aviso: enteiro e por partes en **Avisos**, a parte
de cada liña na **ficha** desa liña, e unha franxa que leva a el no **taboleiro** das paradas,
coas liñas desa parada que nomea. Sempre coas palabras do aviso, e só mentres o dato é
fresco. Os horarios non se tocan: se o aviso di «ata as 03:07» sen publicar as saídas desas
horas, a app non as inventa, e o aviso ao lado é o que explica a diferenza. Se o formato
cambia, queda só o titular da campá.

E o que o aviso cambia, a app tamén o usa (`src/utils/noticeChanges.ts`). Le del os días
(«os días 3, 4, 5, 9, 10, 11 e 12 de outubro»), ata que hora segue cada liña, que paradas
deixa e onde para no seu lugar —unha a unha ou nunha lista, «quedan suprimidas las paradas
de …»—, e que paradas se trasladan. O nome que dá o aviso emparéllase coas paradas desa
liña, e só cando o emparellamento é claro: «Praza de Bretaña» é «Praza Bretaña», e «Avda.
Ramón Ferreiro (Femenino)» é «Ramón Ferreiro (Feminino)» e non «(Anexa)». Un nome curto
vale se todas as súas palabras están nunha soa parada da liña: no aviso de obras de
novembro de 2026, «Obras públicas» é «Rda. Muralla (Obras Públicas)» e «R/Montevideo»
«Rúa Montevideo 7 (Sanatorio NSOG)», mentres «Rda. Muralla», que son tres paradas da 12,
queda nas palabras do aviso. Un tramo suprimido, «queda suprimido el tramo A – B», tamén se
le: deixa a parada de A e as seguintes ata a primeira parada de B no percorrido, que é onde
segue. B é unha rúa, así que abonda con que a parada leve as súas palabras. No mesmo aviso
de obras, «el tramo Bolaño Rivadeneira – Ronda Muralla» deixa Bolaño Ribadeneira 1, de onde
saen a 7, a 8 e a 9. Se despois de A non hai ningunha parada de B, como na 9, que sae pola
Avda. da Coruña, só se deixa A. Eses días, ou mentres estea publicado se non nomea ningún:

- No **taboleiro** dunha parada que unha liña deixa, dísese e dise onde para; as súas
  saídas seguen na lista, riscadas, marcadas e sen campá. A franxa do aviso vai pregada: á
  vista quedan o titular e o que cambia nesa parada, e os días, as horas finais e os cortes
  de tráfico, a un toque. Desde a última saída impresa dunha liña nesa parada, a súa hora
  final e de quen é a palabra despréganse soas: a esa hora son a única resposta que hai.
- Na **folla da parada no mapa** e nas **paradas gardadas** da portada, o mesmo: a saída
  riscada e marcada, e as mesmas frases do taboleiro. Unha liña gardada non dá os seus
  minutos nunha parada que deixa.
- En **Avisos**, por riba dos avisos, van as paradas gardadas onde o aviso cambia algo,
  cada unha coas mesmas frases e un toque ao seu taboleiro. Un aviso nomea as súas paradas
  entre moitas, e ata agora quen lía tiña que buscar nel as súas. Só sae o que se leu: que
  unha parada gardada non estea non quere dicir que o aviso non a toque. O taboleiro, a
  folla, as paradas gardadas e Avisos len o aviso dunha soa maneira (`atStop`).
- **Ruta** non propón subir nin baixar desa liña alí. A súa franxa vai pregada igual, coa
  mesma regra na parada onde o traxecto sobe a cada liña.
- A **ficha** da liña resume os seus cambios; o texto do aviso vai pregado debaixo.
- De noite, o aviso de «sen servizo» di que liñas seguen, ata cando, e que iso o di o aviso
  de buslugo.com, sen horario oficial que saibamos. Pola mañá, antes do primeiro bus, non:
  esa noite xa acabou.

A noite pertence ao día no que empezou: ás dúas da mañá do 10 rexe o 9. Todo vai marcado
como do aviso, e ningunha hora sae como saída: o aviso di ata cando, non cando pasa. Unha
hora final xa pasada non se di, e o lugar vai coa hora con que se escribiu: «ata as 03:00
(Cementerio)» non di onde remata a 01:00 dos días 5 e 12.

**Un aviso remata cos seus propios días.** Se o do San Froilán segue en buslugo.com
o 13, a app volve ser a de antes desde as 05:00 dese día, tamén o «1» de «Máis» e Avisos;
un aviso que non nomea días non remata así. O que di desde cando e para canto tempo («desde el
día 19/10/26 … (previsión 2 semanas)») dío Avisos, e pasada esa data engade que segue
publicado; as obras tardan, así que segue pechando paradas outro tanto, e despois sae de
toda a app, Avisos incluído, aínda que buslugo.com o teña publicado. E Ruta le o aviso da noite na que sae a
viaxe, non o do momento da pregunta: á unha da madrugada do 13 a noite aínda é a do 12,
pero o primeiro bus da mañá xa para en Praza Bretaña. Fóra dos días do aviso, nada se pecha
nin se risca.

A consulta faise **desde o servidor** (o navegador non pode por CORS), contra buslugo.com e
a lista de novas do Concello. Se non hai servidor —ou non responde— úsase a copia que
deixou a tarefa programada e amósase **cando se tomou**, en lugar de facela pasar por
actual; se o que xa está na pantalla é máis novo ca a copia, queda iso, coa súa data. Coa app
aberta pregúntase outra vez cando a última pregunta ten media hora, ou ao volver a ela: unha
app instalada espértase e non se carga, e cunha pregunta por carga os avisos do luns seguían
o mércores. Unha pregunta que falla repítese aos dous minutos, porque un teléfono esperta antes
ca a súa rede. O tic de «todo normal» só vai sobre unha lectura de menos de doce horas, e non
cando o servidor di que buslugo.com non lle respondeu. A lista do Concello lese despois da de buslugo.com e ten catro segundos. Cada
lectura deixa unha liña no rexistro do servidor, co que tardou e, se falla, o motivo.
Desde Deno Deploy, onde estivo o worker ata novembro de 2026, o Concello non contestaba, así
que o worker só le buslugo.com; a lista léna a copia de cada hora, que desde GitHub conecta
unha vez de cada dez (4 de 40, do 13 ao 24 de novembro de 2026), e un `server.ts` propio. Por
iso a copia garda unha semana o que unha lectura trouxo, e a app xúntalle ao que contesta o worker
as novas do Concello da copia, cada unha coa súa data.

**Tarifas** (`/tarifas`) leva os títulos de transporte tal e como os publica a concesionaria,
**cada un coa súa fonte enlazada**: billete ordinario, bono ordinario e bono social da
Tarxeta Cidadá, e a **Tarxeta do Transporte Metropolitano de Galicia (TMG)**, válida na rede
urbana de Lugo desde que a cidade entrou na Área de Transporte Metropolitano en 2012. Máis
as normas a bordo, as preguntas frecuentes e os contactos. Os do Concello e do operador van
nunha tarxeta, e os deste proxecto noutra debaixo, **«Sobre esta app»**: que non é oficial,
que a localización non sae do dispositivo, o código, avisar dun erro e o correo. É o mesmo
pé que «Máis» no teléfono, e no escritorio, onde non hai «Máis», o único sitio onde
están.

---

## De onde saen os datos

Non hai datos escritos a man. `stops.json` e `lines.json` xéranse a partir de:

1. **buslugo.com** — unha web independente que publica as liñas e os horarios da concesionaria. De cada páxina de liña extráense o
   itinerario ordenado de ambos sentidos, o identificador oficial de cada poste, as
   correspondencias con outras liñas e o cadro horario por tipo de día.

2. **Relacións de ruta de OpenStreetMap** — o itinerario que a comunidade levantou para
   cada liña, nos dous sentidos, etiquetado co operador. É a fonte do **trazado que se
   debuxa**: 45 dos 48 sentidos. Ver [O trazado que se debuxa](#o-trazado-que-se-debuxa).

3. **OSRM** (`router.project-osrm.org`) — conduce entre paradas consecutivas e devolve a
   **distancia e o tempo de condución de cada tramo**. Deses tempos saen os tramos que o
   cadro horario non fixa. Segue sendo o trazado de reserva onde OSM non chega.

4. **OpenStreetMap** — cartografía base do mapa e, vía Overpass, os equipamentos
   levantados en cada poste (marquesiña, banco). O operador non publica eses datos; 410
   das 429 paradas están emparelladas cun poste de OSM a menos de 45 m, e o que ninguén levantou queda como `null`, non como "non".

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/datos-dark.png">
  <img src="docs/diagrams/datos-light.png" alt="Diagrama de onde sae cada ficheiro de src/data/: buslugo.com e OSRM alimentan importOfficialData.ts; Overpass, importOsmRoutes.ts e importStopAmenities.ts; Overpass e o MDT05 do IGN, importWalkNetwork.ts e importElevation.ts. Cada un deixa a súa instantánea en data/ (as alturas, en .cache/), e desde aí buildDataset.ts constrúe stops.json, lines.json e route-geometry.json, e buildWalkGraph.ts walk-network.json.">
</picture>

O operador **non publica ningún trazado**, só listas de paradas e cadros horarios. Non
existe, polo tanto, unha fonte autorizada da liña que segue o bus: hai que reconstruíla.

### O trazado que se debuxa

Pintar a liña preguntándolle a OSRM como iría un coche entre paradas consecutivas
responde a outra pregunta, e falla de dous xeitos que se poden medir:

- **Rodeos que o bus non dá.** As liñas 7, 8, 9 e 12 rematan en Bolaño Rivadeneira, no
  casco histórico. Un coche non entra, así que OSRM daba a volta enteira á muralla: 2127
  metros para un salto de 372. A liña 8 de volta saía de 4,1 km fronte aos 2,3 reais.
- **Paradas listadas onde non van.** A páxina do operador imprime tres paradas da ida da
  5.1 (Fonte dos Ranchos, Doutor Gasalla e Ramón Ferreiro) ao principio da volta. Lido ao pé
  da letra, ese itinerario cruza a cidade de ida e volta: **19,0 km** para un percorrido de
  8,2. O seu número di onde van, e ata a rolda 145 pasábanse para o final da volta.

Por iso o trazado sae das relacións de ruta de OSM cando as hai. Só se acepta unha se
describe ese sentido: número de liña correcto, remata onde remata o sentido, todas as
paradas preto da liña e en orde ao longo dela. Se a orde publicada non cadra pero a que
implica o trazado si — e acurta o itinerario drasticamente — repárase a orde e dise no
log. Hoxe: **45 sentidos co itinerario topografiado, 3 con OSRM**, e o 99% do que se
debuxa cae sobre o itinerario de OSM.

Efecto medido: os tramos cun desvío viario superior a 4x son **3 de 1161**.

**O que isto non resolve.** Unha relación de OSM di por onde vai o bus; as etiquetas de
acceso das rúas son outro levantamento distinto, e nese remate do casco histórico
discrepan. `pnpm data:osm` mide e lista os metros de cada ruta que caen sobre vías
pechadas a vehículos sen excepción para o bus:

| Liñas | Metros | Onde |
| :--- | ---: | :--- |
| 7, 8, 9, 12 (ambos sentidos) | 230–385 | Montevideo, San Fernando, Bolaño Rivadeneira |
| 11 (Calde → Ramón Ferreiro) | 317 | pista sen nome ao sur |

Todo o demais: cero. Son 0,93 km de 158. O operador publica paradas nesas rúas e OSM ten
alí unha parada de bus levantada sobre o terreo, así que algo pasa por elas; pero ningunha
vía leva `bus=yes` nin `psv=yes`.

**O bus si pasa, e por onde di OSM.** Visto no terreo coa liña 9 e comprobado nos datos
para as catro: entran no casco pola **Porta do Bispo Odoario** e saen pola **de San
Fernando**, as dúas a 0 m do trazado, e cada porta nun só sentido. O que falta é unha
etiqueta nas rúas, non un rodeo do bus.

As vías concretas ás que lles falta a excepción, medidas con `tools/checkOsmGeometry.ts`:
Rúa Bolaño Rivadeneira (unha delas con `access=no motor_vehicle=private`), Rúa de San
Fernando e Rúa Montevideo, todas `highway=pedestrian`. Corrixilo é unha contribución a
OpenStreetMap, non un cambio neste repositorio; mentres non se faga, o número segue medido
e o aviso segue dicindo o que se sabe.

A aplicación **non chama a ningunha destas fontes en execución**: os ficheiros xerados
van no repositorio. As fontes só se consultan ao rexenerar os datos.

### Por que non se usa GTFS

Comprobouse, e **non existe un GTFS público da rede urbana de Lugo**:

- O ficheiro do [Punto de Acceso Nacional](https://nap.transportes.gob.es/Files/Detail/1386)
  (esa páxina dá 404 desde polo menos o 31 de outubro de 2026)
  **non é o bus urbano**. É o feed *interurbano* da
  Xunta de Galicia: 127.784 viaxes, 6.594 rutas e 22.386 paradas repartidas por Lugo,
  A Coruña, Pontevedra, Ourense, Asturias, León e Zamora. O servizo urbano de Lugo é
  unha concesión do Concello (AULUSA), non da Xunta, e non está aí dentro.
- **Transitous** (agregador aberto, sen chave de API) ten ese mesmo feed da Xunta
  ingerido. Consultando o recadro da cidade de Lugo devolve 45 paradas, **todas** do
  feed interurbano. Non hai ningún feed municipal.
- buslugo.com non publica GTFS (`/gtfs.zip` devolve 404) e o portal de datos abertos do
  Concello non expón o dataset.
- **Moovit** amosa a rede como «Urbanos de Lugo (Monbus)», con horarios do 22 de decembro de
  2026: algún ficheiro da concesionaria recibe, pero ninguén o publica nin di con que
  licenza. Aquí serviu para contrastar, liña por liña, e non entra na build
  ([DATA.md](DATA.md)).

Polo tanto **buslugo.com é a fonte lexible máis completa**. Non é da concesionaria nin do
Concello: di de si mesma que é un proxecto independente. O que publica si é o horario da
concesionaria: o 27 de decembro de 2026, 445 das 447 horas que hai aquí estaban, liña por
liña, no PDF de «Líneas y Horarios» de [urbanoslugo.com](http://urbanoslugo.com/es/), a web
de Monbus Urbanos (de abril de 2023; as outras dúas, en `DATA.md`), e as horas de fin de servizo
que o Concello deu o 1 de outubro de 2026 son as mesmas. Por iso «o operador
publica», neste documento, quere dicir a concesionaria, lida en buslugo.com. Se algún día aparece un GTFS
municipal, substituír o scraper por un lector de GTFS afecta só a
`tools/importOfficialData.ts`; o resto do proxecto non cambia.

### Identificadores de parada

O operador numera cada parada **unha vez por liña e sentido**, polo que un mesmo poste
aparece con moitos identificadores distintos (a parada de Sindicatos ten 21). O
xerador agrúpaos por poste físico e conserva todos os identificadores en `officialIds`,
para que calquera enlace QR antigo siga resolvendo.

---

## Cifras da rede

| | |
| :--- | ---: |
| Liñas | 24 |
| Sentidos | 48 |
| Paradas (postes físicos) | 429 |
| Paradas cun código QR no poste | 275 |
| Sentidos co itinerario topografiado en OSM | 45 / 48 |
| Sentidos debuxados coa ruta dun coche | 3 / 48 |
| Liñas con horario oficial | 24 / 24 |
| Expedicións diarias (laborable) | 787 |
| Lonxitude da rede | 436 km |

As 24 liñas inclúen a **5DS** e os **catro ramais rurais da liña 11** (Pías, Bóveda,
Calde e Santa Comba), que se publican por separado porque son servizos distintos.

`pnpm data:audit` imprime estas cifras actualizadas xunto cos tramos sospeitosos (as
expedicións, as dos tres tipos de día, corra o día que corra). Medidas o 31 de outubro de 2026, e
as expedicións o 27 de decembro.

---

## Arquitectura

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/arquitectura-dark.png">
  <img src="docs/diagrams/arquitectura-light.png" alt="Diagrama da arquitectura: GitHub Pages serve a app e a copia de avisos ao navegador, onde o Service Worker a garda para usala sen rede; src/data/*.json alimenta o motor de horarios, co planificador nun worker, e este a SPA de React, que pide os trazados ao mapa de MapLibre, e o mapa as teselas de Lugo, tamén a GitHub Pages. A SPA pide /api ao worker de Cloudflare Workers, que le os avisos de buslugo.com e os minutos dun poste de info.urbanoslugo.com; autoaloxada, pídea a Express 5, co mesmo código, que le ademais a lista de novas do Concello.">
</picture>

O reparto que importa é ese: **todo o cálculo de horas ocorre no navegador**, sobre os
JSON que viaxan no paquete. A app só lle pide á API o que o navegador non pode facer por
si mesmo, porque esas páxinas non serven CORS: os avisos de buslugo.com e os minutos dun
poste na páxina do operador detrás do seu QR. E segue funcionando sen ela. No sitio
publicado en GitHub Pages, a API é un worker en Cloudflare Workers (`worker/index.ts`), e sen
el os avisos saen da copia que a build toma cada hora. Quen a aloxe el mesmo ten Express
(`server.ts`), co mesmo `src/services`, que ademais le a lista de novas do Concello. As
outras rutas da [API REST](#api-rest) son de Express, para quen as queira usar; a app
non chama ningunha.

---

## Estrutura do repositorio

```
├── src/
│   ├── components/
│   │   ├── Map/
│   │   │   ├── TransitMap.tsx      o mapa da rede: estado e capas
│   │   │   ├── MapControls.tsx     o panel lateral / a folla de controis, un só marcado
│   │   │   ├── useFollowMe.ts      seguir o móbil no mapa: o punto, o círculo, o reloxo
│   │   │   ├── useHold.ts          un mapa centrado no lector ata que o move
│   │   │   ├── reader.ts           ti no mapa: o punto, o círculo da precisión e cara a onde miras
│   │   │   ├── RouteLayer.tsx      polilinas de percorrido
│   │   │   ├── RouteMap.tsx        mapa dun traxecto planificado
│   │   │   ├── trip.ts             os alfinetes A e B e o encadre, para ese mapa e o de escoller en Ruta
│   │   │   ├── StopLayer.tsx       marcadores de parada
│   │   │   ├── VehicleLayer.tsx    marcadores de vehículo
│   │   │   ├── NearbyMiniMap.tsx   as poucas paradas arredor de ti, debuxadas
│   │   │   ├── LazyNearbyMiniMap.tsx  o minimapa, e nada del ata que está en pantalla
│   │   │   ├── StopSheet.tsx       a parada aberta onde a tocaches, co seu taboleiro
│   │   │   ├── LinesHereSheet.tsx  «Liñas por aquí»: as que pasan onde tocaches
│   │   │   ├── StopNames.ts        os nomes das paradas, nun canvas propio
│   │   │   ├── nameLayout.ts       onde vai cada nome sen tapar outro, outra parada nin a ti
│   │   │   ├── mapStyle.ts         o estilo de cada tema, e se este navegador pode debuxar o mapa
│   │   │   ├── mapLayers.ts        a orde das capas propias, as etiquetas ao pasar o rato e os toques xa collidos
│   │   │   ├── shadersAside.ts     os programas do mapa, enlazados na GPU sen parar a páxina
│   │   │   ├── MapUnavailable.tsx  o aviso no sitio do mapa cando o navegador non o pode debuxar
│   │   │   ├── palette.ts          as cores do mapa, lidas dos tokens de index.css, e DRAW, os seus tamaños
│   │   │   └── popupHtml.ts        os anacos de HTML dos globos do mapa, escapados
│   │   ├── planner/
│   │   │   ├── PlaceField.tsx      o campo de orixe ou destino, coas suxestións
│   │   │   ├── TripOptions.tsx     as alternativas, en filas comparables
│   │   │   ├── Itinerary.tsx       paso a paso
│   │   │   ├── askPlanner.ts       a pregunta ao worker do planificador, e na páxina se non hai worker
│   │   │   ├── planner.worker.ts   o planificador fóra do fío da páxina
│   │   │   └── walkCorrection.ts   a aritmética da camiñada medida fronte á estimada
│   │   ├── ui/
│   │   │   ├── LineBadge.tsx       a insignia dunha liña, a mesma en todas partes, tamén nos popups
│   │   │   ├── Provenance.tsx      de onde vén unha hora: sólido publicado, descontinuo derivado;
│   │   │   │                       o «~» dunha hora calculada; e que esta app non é a do operador
│   │   │   ├── controls.tsx        os controis: botón de icona, de pechar e de volver, estrela,
│   │   │   │                       fichas de escolla, avisos, pregables, campo de hora, veo e
│   │   │   │                       control segmentado
│   │   │   ├── Drawer.tsx          os favoritos: folla desde abaixo no móbil, panel pola dereita no escritorio
│   │   │   ├── Sheet.tsx           a folla desde abaixo: a do mapa, «Máis», as de ⋯ e o filtro de liñas
│   │   │   ├── Dock.tsx            a fila que cada pantalla pon enriba das pestanas, e o seu botón
│   │   │   ├── DialogTitle.tsx     o título dun diálogo, coa súa tesela
│   │   │   ├── Pane.tsx            un lado dunha pantalla de dous paneis
│   │   │   ├── later.tsx           un compoñente que se carga á parte, sen a espera de 300 ms de React
│   │   │   ├── Kept.tsx            unha pestana que segue montada: agochada, non se volve pintar
│   │   │   ├── SectionLabel.tsx    as versaletas sobre un bloque
│   │   │   ├── SectionTitle.tsx    o título dunha sección ou dunha tarxeta
│   │   │   ├── NameStack.tsx       un nome e, debaixo, a liña que di cal ou onde
│   │   │   ├── PoleCode.tsx        o código impreso no poste
│   │   │   ├── NoticeHere.tsx      o que fai o aviso nunha parada, as mesmas frases en taboleiro, mapa e portada
│   │   │   ├── StopRank.tsx        o número dunha parada pola súa distancia, o mesmo no mapa pequeno
│   │   │   ├── CountBadge.tsx      a conta de avisos
│   │   │   ├── Figure.tsx          o número grande dunha pantalla, coa súa unidade
│   │   │   ├── EmptyState.tsx      o que se amosa onde iría unha lista ou unha resposta
│   │   │   ├── OnTripMark.tsx      o punto da viaxe en curso, na barra e no rail
│   │   │   ├── Wordmark.tsx        o nome da app á cabeza da navegación
│   │   │   ├── AboutProject.tsx    non oficial, privacidade, código e contacto, ao pé de «Máis» e en Tarifas e info
│   │   │   └── Settings.tsx        as filas de escoller: tema, tamaño do texto e a pestana de entrada; o idioma, para «Máis» e o rail
│   │   ├── AppBars.tsx             o que rodea a pantalla: buscador, pestanas e «Máis», e o seu aberto ou pechado
│   │   ├── SearchBar.tsx           buscador único: cápsula enriba das pestanas no móbil, arriba e co QR no escritorio
│   │   ├── BottomNav.tsx           navegación en móbil
│   │   ├── SideNav.tsx             rail de navegación en escritorio
│   │   ├── MoreSheet.tsx           «Máis»: avisos, tarifas, axustes e o idioma (móbil)
│   │   ├── SettingsView.tsx        Axustes: pantalla, avisos, o gardado no móbil e a versión
│   │   ├── StopHome.tsx            gardadas, vistas hai pouco e preto de min
│   │   ├── StopArrivalsView.tsx    taboleiro de chegadas
│   │   ├── LinesView.tsx           liñas e horarios
│   │   ├── RoutePlannerView.tsx    planificador: a pregunta e a resposta; as partes en planner/
│   │   ├── TripCompanionView.tsx   «vou nesta»: a pantalla para a viaxe
│   │   ├── AlertsView.tsx          avisos do servizo e cortes anunciados polo Concello
│   │   ├── FaresView.tsx           tarifas, normas a bordo e contacto
│   │   ├── FavoritesDrawer.tsx     favoritos, e o QR que os pasa a outro dispositivo
│   │   ├── FeedbackModal.tsx       formulario de problemas e suxestións sen conta
│   │   ├── QrScannerModal.tsx      escáner QR: un poste, ou as gardadas doutro móbil
│   │   ├── ErrorBoundary.tsx       illa un fallo nunha pestana sen tirar a app
│   │   └── navSections.ts          as seccións, nun sitio: rail, barra e «Máis»
│   ├── data/                       SÓ o que viaxa no paquete
│   │   ├── stops.json              XERADO — o que le a app
│   │   ├── lines.json              XERADO — o que le a app
│   │   ├── route-geometry.json     XERADO — trazados, baixo demanda
│   │   ├── walk-network.json       XERADO — 21.175 cruces, 29.614 arestas
│   │   ├── map-style-light.json    XERADO — o estilo do mapa base, paleta clara
│   │   ├── map-style-dark.json     XERADO — o mesmo, paleta escura
│   │   ├── squares.json            XERADO — nome e centro das prazas, de OSM (ODbL)
│   │   ├── places.json             XERADO — 2.122 sitios que atopa Ruta, de OSM e das cadeas (ODbL)
│   │   ├── official-places.json    XERADO — os outros 57, do SERGAS e da Xunta (CC BY-SA 4.0)
│   │   ├── streets.json            XERADO — as 798 rúas da rede peonil, un punto en cada unha (ODbL)
│   │   ├── addresses.json          XERADO — 18.097 portais con número, do Catastro, baixo demanda
│   │   ├── festivos.json           os festivos que corren como domingos, por ano e coa súa fonte
│   │   ├── structuralNotices.ts    os avisos permanentes, escritos a man, coa data da súa revisión
│   │   ├── routeGeometry.ts        carga os trazados baixo demanda
│   │   └── transitData.ts          carga dos datos + tarifas
│   ├── services/
│   │   ├── alertSyncService.ts     avisos do servizo (só servidor)
│   │   ├── feedback.ts             envío de avisos e suxestións ao buzón privado en GitHub
│   │   ├── operatorTimes.ts        os minutos do operador detrás do QR
│   │   ├── readCapped.ts           teito de 512 KB en cada lectura de fóra
│   │   ├── stopAlarm.ts            alarma de proximidade á parada
│   │   ├── heading.ts              o compás do teléfono, só mentres un mapa te debuxa
│   │   ├── walkingPath.ts          onde camiña un plan; a ruta faina walkRouter
│   │   └── apiUrl.ts               onde pedir `/api/…`: co servidor ao lado ou co worker
│   ├── hooks/
│   │   ├── useTabRoute.ts          a pantalla no historial: a pestana e a ficha dunha liña no enderezo, o aberto e o desprazamento no estado
│   │   ├── useServiceAlerts.ts     avisos, ou a instantánea coa súa data
│   │   ├── useOperatorTimes.ts     os minutos do operador, se hai servidor
│   │   ├── useTheme.ts             clara / escura / automática
│   │   ├── useStoredList.ts        gardadas, últimas paradas e últimas rutas: unha lista no dispositivo
│   │   ├── useTouchMotion.ts       o rebote ao final dunha lista e o afundido do que se preme
│   │   ├── useTripCompanion.ts     a viaxe en curso, por riba das pestanas
│   │   ├── useDialog.ts            Escape e o atrás pechan, foco atrapado e foco devolto
│   │   ├── useBackLayer.ts         o que se pon enriba é un paso no historial: o atrás pécha o primeiro
│   │   ├── useKeyboardFit.ts       co teclado aberto no Safari do iPhone, a app ao oco que el deixa
│   │   ├── useIsDark.ts            se a paleta escura está activa agora mesmo
│   │   ├── useClock.ts             o reloxo, relido cada N segundos e ao espertar o teléfono: nada se descarga
│   │   ├── useWalkPaths.ts         o camiño a pé real de cada tramo, calculado no dispositivo
│   │   ├── useAddresses.ts         pide os portais a primeira vez que unha busca nomea un
│   │   ├── useSeen.ts              se algo chegou á pantalla: ata entón non se constrúe o seu mapa
│   │   ├── useShareLink.ts         compartir unha ligazón: o panel do teléfono, ou copiala
│   │   └── useMapLibre.ts          un mapa de MapLibre: estilo por tema, zoom e compás, nome accesible, o aviso sen WebGL2
│   ├── utils/
│   │   ├── schedule.ts             calendario e cadro horario
│   │   ├── arrivals.ts             próximos pasos por parada e seguinte saída dunha liña
│   │   ├── planner.ts              o planificador: directo, un transbordo, a pé, e a orde entre eles
│   │   ├── plannerJob.ts           unha pregunta ao planificador como datos, para cruzar ao worker
│   │   ├── vehicles.ts             onde van os autobuses, derivado do cadro horario
│   │   ├── places.ts               camiñada estimada, lugares, resolver o que se escribe, paradas preto
│   │   ├── addresses.ts            «rúa número» lido como portal, e o portal que lle responde
│   │   ├── boardAlerts.ts          os avisos dun taboleiro, gardados mentres o navegador está pechado
│   │   ├── links.ts                o que abre unha ligazón: ?parada=, as ?linea= vellas, a pregunta de Ruta (?de=&a=, ou ?a= só), a liña dun slug e as gardadas doutro móbil (#gardadas=)
│   │   ├── serviceLabels.ts        días, frecuencia e sentido no idioma da IU
│   │   ├── operatorNotices.ts      o aviso de buslugo.com repartido por liñas, coa súa lingua
│   │   ├── noticeChanges.ts        o que cambia un aviso, lido das súas palabras: días, horas finais, paradas
│   │   ├── geo.ts                  a única Haversine
│   │   ├── tripProgress.ts         que parada pasei, contra o GPS; e a máquina da viaxe
│   │   ├── walkRouter.ts           A* sobre a rede peonil, no propio móbil
│   │   ├── snapshotAge.ts          cando unha copia deixa de falar do presente
│   │   ├── searchUtils.ts          buscador
│   │   ├── clock.ts                se o reloxo do dispositivo coincide co de Lugo
│   │   ├── html.ts                 quitar as etiquetas ao HTML alleo, e escapalo para os globos do mapa
│   │   └── storage.ts              localStorage e sessionStorage, protexidos, nun sitio
│   ├── fonts/                      as dúas caras variables + OFL.txt
│   ├── index.css                   o vocabulario visual enteiro, por papel, e as clases dos patróns que se repiten
│   ├── fonts.css                   XERADO por tools/importFonts.ts
│   ├── i18n/                       gl.ts · es.ts · en.ts; index.ts dá o idioma por contexto (useT),
│   │                               translations.ts os mesmos dicionarios sen React, para o motor e o worker
│   ├── security/
│   │   ├── csp.ts                  unha política, para a meta e para a cabeceira
│   │   ├── rateLimit.ts            teito de peticións por enderezo, no servidor Express
│   │   └── themeInit.ts            o script de antes do primeiro pintado (o tema, o tamaño do texto, e se se ve a primeira pantalla), e o seu hash
│   ├── firstScreen.tsx             a portada de quen entra por primeira vez, renderizada na build dentro das páxinas de paradas
│   ├── project.ts                  onde vive este proxecto, nun sitio: a ligazón das incidencias, o correo de contacto e o User-Agent
│   ├── routes.ts                   os slugs das pestanas, nunha soa lista, e o dunha liña
│   ├── seo.ts                      título, descrición e canónica por pestana e por liña, sitemap, datos estruturados
│   ├── types.ts
│   ├── App.tsx
│   └── main.tsx
├── public/                         ficheiros que van tal cal á raíz do sitio
│   └── alerts.json                 INSTANTÁNEA — avisos, refrescada por CI; fóra do paquete a propósito
├── data/                           SÓ entradas da build; a app non as importa
│   ├── official-raw.json           INSTANTÁNEA — scraping de buslugo
│   ├── osm-routes.json             INSTANTÁNEA — relacións de OSM (Overpass)
│   ├── places-checked.json         Á MAN — os sitios de OSM que unha busca en Google Maps atopou pechados ou noutro sitio
│   ├── routes.json                 INSTANTÁNEA — xeometría de OSRM
│   └── stop-amenities.json         INSTANTÁNEA — equipamentos de OSM
├── tools/
│   ├── importOfficialData.ts       descarga e axuste viario (lento, cacheado)
│   ├── importStopAmenities.ts      equipamentos de parada desde OSM
│   ├── importSquares.ts            as prazas como áreas, desde OSM, para o seu nome no mapa
│   ├── importPlaces.ts             os sitios a un paseo dunha parada, de OSM, as cadeas, o SERGAS e a Xunta, para a busca de Ruta
│   ├── importAddresses.ts          os portais con número do Catastro, nomeados como a rede peonil, a man e unha vez
│   ├── importTiles.ts              o mapa de Lugo, cortado do planeta de OpenFreeMap e gardado en public/map
│   ├── pmtiles.ts                  le por anacos un arquivo PMTiles, só con zlib (o de AllThePlaces, o de OpenFreeMap)
│   ├── buildDataset.ts             xera stops.json e lines.json (rápido)
│   ├── putRight.ts                 onde a páxina dunha liña está mal ou vella, e o que se publica no seu lugar
│   ├── importOsmRoutes.ts          relacións de ruta desde Overpass
│   ├── importWalkNetwork.ts        as vías camiñables de Lugo desde Overpass
│   ├── importElevation.ts          o MDT05 do IGN, só onde se pode camiñar
│   ├── terrain.ts                  le o TIFF do IGN e coloca cada altura
│   ├── buildWalkGraph.ts           fainas grafo (cruces, arestas e polilinas) e escribe streets.json
│   ├── compareWalkRouter.ts        o noso enrutador fronte ao de FOSSGIS
│   ├── checkLandmarks.ts           onde din OSM e Wikidata que están os sitios
│   ├── fetchAlerts.ts              refresca a instantánea de avisos (CI)
│   ├── calibrateWalking.ts         mide o factor de rodeo peonil
│   ├── validateRideTimes.ts        contrasta os tempos de percorrido
│   ├── compareOperatorTimes.ts     os nosos minutos fronte aos do operador
│   ├── reconcile.ts                coteja o dataset con buslugo, liña a liña
│   ├── reconcileSelfTest.ts        insire faltas para ver se reconcile as caza
│   ├── checkOsmGeometry.ts         SEMANAL — o trazado segue sendo o de OSM?
│   ├── checkFares.ts               SEMANAL — as tarifas seguen sendo esas?
│   ├── checkParsersUnchanged.ts    o HTML de fóra segue tendo a forma esperada (semanal, 4 peticións)
│   ├── checkHolidaysAhead.ts       SEMANAL — desde novembro, falla mentres falten os festivos do ano seguinte
│   ├── checkNoticesReviewed.ts     SEMANAL — falla se un aviso permanente leva máis de cinco semanas sen revisar
│   ├── checkTilesRenewed.ts        SEMANAL — falla se as teselas publicadas levan máis de cincuenta días sen renovarse
│   ├── osm.ts                      Overpass, coseduras e metros restrinxidos
│   ├── hydrateGeometry.ts          pon a xeometría viaria nas liñas, como fai o navegador
│   ├── buildMapStyle.ts            o estilo do mapa base, derivado do par de OpenFreeMap
│   ├── cdp.ts                      un navegador dirixido por cable, para medir onde corre a app
│   ├── buildDiagrams.ts            redebuxa os diagramas deste README
│   ├── importFonts.ts              baixa a tipografía e escribe os @font-face
│   ├── stress*.ts                  carga e disparates: parsers, motor, HTTP, rede morta ou
│   │                               lenta no navegador, planificador e invariantes
│   ├── auditBrowser.ts             WCAG 2.2 A e AA estado por estado: axe-core, sondas propias e Tab
│   ├── visualDiff.ts               fotografa eses estados en dúas builds e compara píxel a píxel
│   ├── journeys.ts                 cada tarefa por cada entrada, co dedo: toques, alcance, teclado e volver
│   ├── auditWebkit.ts              os estados do teléfono en WebKit, o motor de Safari
│   ├── png.ts                      le as capturas da auditoría, para atopar un punto no mapa pola súa cor
│   ├── fullAudit.ts                informe de calidade de datos
│   ├── lib.ts                      o que cada ferramenta levaba repetido: raíz, JSON, estatísticas
│   ├── checkPolicy.ts              política do repositorio: fixacións, disparadores, documentos, vocabulario visual
│   ├── runTests.ts                 test.ts en varias copias á vez, unha por núcleo ata oito: `pnpm test`
│   └── test.ts                     comprobacións executables
├── .github/workflows/
│   ├── deploy-pages.yml            publica en Pages: push, por calendario e a man
│   ├── deploy-worker.yml           publica a API en Cloudflare Workers, se ten token
│   ├── check-source.yml            luns: reconcile + xeometría + tarifas + analizadores
│   ├── measure.yml                 luns: measure:browser, audit:browser e stress:network, como artefacto
│   └── ci.yml                      en cada push menos a main, e en cada proposta: lint, test, check:policy, check:deep, build e audit:browser
├── worker/                         a API que Pages non pode servir (opcional)
├── design/                         artboards do redeseño (.dc.html), canvas.json, e as notas de traballo:
│                                   o rexistro de probas, os pendentes e a auditoría SEO
├── docs/                           o que se decidiu (DECIDIDO.md), os guións para probar a man nun
│                                   teléfono e cun lector de pantalla, e diagrams/, os deste README
├── server.ts
├── CONTRIBUTING.md                 o pouco que hai que saber para que un cambio entre á primeira
├── DATA.md                         procedencia e condicións dos datos
├── NOTICE.md                       librarías, tipografía e a quen pertencen
├── PRIVACY.md                      que fai esta app cos teus datos
├── SECURITY.md                     como informar dun fallo de seguridade
├── vite.config.ts
└── wrangler.toml                   a API en Cloudflare Workers: o paquete de worker:build, tal cal
```

`design/` garda o redeseño como artboards da canvas de Claude Design: cada pantalla
nun `.dc.html` e o `canvas.json` que os coloca. Son o rexistro de por que a interface
é como é —as alternativas que se descartaron seguen aí— e ábrense coa canvas, non
como páxinas soltas. O ficheiro sementado que a canvas publica é un artefacto de
compilación e non se commitea. Ao seu lado van as notas de traballo —o rexistro de cada
rolda de probas, os pendentes e a auditoría SEO—, escritas para quen desenvolve; o que se
decidiu e por que está en [`docs/DECIDIDO.md`](docs/DECIDIDO.md).

`docs/diagrams/` garda os tres diagramas deste README como o JSON do que se debuxan, e as
dúas imaxes —clara e escura— que GitHub amosa. O visor `.html` que os acompaña non se
commitea: `pnpm diagrams` reprodúceo desde o mesmo JSON byte a byte, así que sería medio
megabyte por diagrama de algo que xa está no repositorio. Editar unha caixa é editar o
JSON e volver correr ese comando, nunca a imaxe.

---

### Por que hai 1,4 MB de JSON que a app non le

`data/official-raw.json`, `data/osm-routes.json`, `data/routes.json` e
`data/stop-amenities.json` non se importan en ningures da aplicación: só os len as
ferramentas. Non son restos.

Viven en `data/` e non en `src/data/` precisamente por iso: `src/data/` é o que se envía,
`data/` é o que alimenta a build, e unha comprobación falla se un dos segundos volve
aparecer no primeiro ou se algo de `src/` o nomea.

Son **instantáneas do que dixeron fontes de terceiros**, e están commiteadas por tres
razóns. Regeneralas require que buslugo.com, Overpass e OSRM estean en pé e devolvan o
mesmo, así que sen elas o dataset non é reproducible. Volver pedilas cada vez sería
machacar servizos alleos e gratuítos. E `pnpm reconcile` compara o que a app amosa
co que dixo o operador, o que precisa gardar o que dixo.

Un `git diff` sobre elas amosa exactamente o que cambiou augas arriba, que é a razón
pola que un scrape se garda en lugar de repetirse.

## Nunca mentir coas horas

É a regra do proxecto. Esta app non recibe posicións de vehículos, así que **nada se
presenta como medido se non o é**, e cada hora que aparece en pantalla di de onde sae.

O operador publicaba os seus propios minutos por parada, na páxina que hai detrás do QR
dos postes; desde novembro de 2026 esa páxina non está (404), e só quedan as horas desta app. A ficha dunha parada aberta desde ese QR, ou desde unha ligazón compartida a
ela, amósaos cando hai servidor que os poida pedir, nun bloque aparte e atribuídos a eles
—«É o dato do operador, non o desta app», nunca «en directo»—, porque o que son eses
minutos non está confirmado por escrito. As horas propias desta app seguen sendo:

| Etiqueta | Significado |
| :--- | :--- |
| `HORARIO OFICIAL` | O operador publica esa hora para esa parada. |
| `~ ESTIMADO` | Saída de cabeceira publicada + tempo de percorrido medido por estrada. |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/etiquetas-dark.png">
  <img src="docs/diagrams/etiquetas-light.png" alt="Diagrama do camiño de cada hora: o cadro publicado entra como reixa completa ou como primeira e última saída cunha cadencia; schedule.ts ancora as expedicións aos puntos horarios e interpola entre eles, e só entón unha hora pode levar HORARIO OFICIAL. As expedicións xeradas pola cadencia e as paradas máis alá do último punto horario saen pola vía de excepción e sempre levan ~ ESTIMADO.">
</picture>

Consecuencias en toda a aplicación:

- Os vehículos do mapa din no seu globo que a posición é **estimada do cadro horario**,
  non medida por GPS. A lenda chámalles «posición estimada», non «en movemento».
- Non hai ningún campo que non se poida encher honestamente: nin velocidade do vehículo,
  nin hora da última posición, nin retraso en segundos, nin accesibilidade por vehículo.
- A ocupación existe porque a hora do día si informa, pero chámase **«ocupación
  prevista»**.
- Os equipamentos de parada (marquesiña, banco) veñen de levantamentos reais de OSM; o
  que ninguén levantou queda baleiro en vez de dicir «non».
- O listado de liñas di **`1 en ruta`**, non «1 GPS»: son os autobuses que segundo o
  cadro deberían estar circulando —unha expedición e a volta na que se converte contan
  unha vez—, e o texto ao pousar o rato explícao.

A etiqueta decídese **por expedición e parada**, non por liña. Unha parada só leva
`HORARIO OFICIAL` se a hora que calculamos para ese bus concreto está literalmente
impresa no cadro. Dúas cousas farían que se sobre-anunciase:

- As expedicións que se xeran a partir da cadencia non están impresas en ningures. A
  liña 2 publica `07:15`, `21:15` e «cada 30 min.»: as `08:45` son unha inferencia
  sólida, pero non unha hora oficial.
- Un punto horario que o cadro nomea como o título da liña —«Tolda», «Abella», «Campus»—
  lese como o extremo do percorrido, que é onde o bus dá a volta. O nome do poste é outro, así
  que a hora úsase para situar o bus pero leva `~`.

Cobertura real hoxe (`pnpm validate:times`): **645 paradas** teñen a súa hora suxeita
por horas do cadro a ambos os lados, e **570** quedan fóra delas e dependen do modelo de
estrada. Nos 35 tramos que se poden contrastar, o erro do modelo fronte ao impreso ten mediana
de −0,7 min, chega a 9,4 min no peor caso lento e a −8,2 no peor rápido, e só o 29% cae dentro de
dous minutos. Por iso o `~` non é decorativo.

Ese tramo máis alá do último punto horario é tamén o único que o mapa se permite recortar:
se o cadro imprime a saída da volta antes de que o modelo faga chegar a ida, o marcador da ida
retírase nesa saída, nunca antes do último punto impreso. Ata decembro de 2026 recortaba 288
expedicións dos tres tipos de día; cos extremos das liñas ben lidos, hoxe non recorta ningunha,
e a frota máxima é de 22 vehículos ás 10:30 dun laborable. Ningunha liña se ve á vez na ida e
na volta agás a 2 e a 6, que levan dous buses.

`pnpm test` inclúe comprobacións que fallan se algunha hora volve presentarse sen dicir de
onde vén, e se algunha parada reclama unha hora oficial que o cadro non imprime.

A regra chega a todas as pantallas, non só ao taboleiro:

- **O planificador e «Vou nesta»** preguntan á expedición, non á dirección enteira, se
  imprime a parada.
- **A ficha de liña** marca `~08:00` nas saídas desde a cabeceira que o cadro non imprime
  —as das dez liñas que publican primeira, última e cadencia, e as das direccións cuxa
  primeira parada non é punto horario— e di por que. Aberta desde unha parada, fai o mesmo
  cos pasos por ela. O punto de «bus aquí» non latexa: é
  unha posición tirada do cadro.
- **O paso a paso** leva a etiqueta baixo a hora de subida, que é a que certifica, e a de
  baixada leva `~` cando é calculada.
- **O aviso «Sen servizo»** sae das mesmas expedicións que len os taboleiros, e o primeiro
  bus é o do día en que circula, con `~` se a hora da que sae non está impresa.
  Pechado co seu ✕ non volve saír, nin outra noite: queda gardado no dispositivo
  ([PRIVACY.md](PRIVACY.md)), ata que se volve amosar en **Axustes**. Pechado só para esa visita, volvía con cada recarga.

Cando non hai saídas no horizonte —ás 03:00, ou un domingo cedo— o taboleiro non queda
só cun «non hai saídas programadas»: di cal é a seguinte, a que hora, con que destino e que
día —«a liña 6 mañá ás 07:35»—, coa súa `~` se é calculada. Quen está na parada precisa
saber se agardar ou marchar. Nunca propón un bus que remata o percorrido nesa mesma parada.

---

## Motor de horarios

`src/utils/schedule.ts` traduce o cadro horario publicado a unha hora de paso por parada.

O operador publica dous formatos e o importador entende os dous:

- **Reixa completa** — unha columna por expedición. Úsase nas liñas sen cadencia fixa.
- **Primeira e última saída** por tipo de día, coa cadencia na cabeceira
  (`L-V laborais (cada 30 min.)`, `S, D e festivos (cada 60 min.)`). As expedicións
  intermedias xéranse a esa cadencia. As liñas con **dous buses** imprimen unha columna por
  vehículo baixo unha soa etiqueta (`Bus 1 7:15 | Bus 2 7:45`), e lense as dúas.

As marcas do cadro (`22:45*`) explícanse nunha liña debaixo del, e tamén se len:
«fin de traxecto en… ás…» é onde remata ese bus; «subirá á igrexa de Muxa» ou «pasa por HULA»,
as únicas viaxes que entran alí; e «primeira saída sábados, domingos e festivos», a hora en que
empezan eses días. Unha nota que o importador non entende dío en voz alta.

**Non todos os buses dunha liña van polo mesmo sitio.** A 3.2 segue ata Nadela catro veces ao
día, os laborables; a 1.2 vai por Infanta Elena a fin de semana e por Benigno Rivera o resto. A
lista de paradas dun sentido leva as de todos, cada expedición di en cales para, e o treito que
só fan algúns leva a súa propia estrada (`branch`), para o mapa e para o bus que o percorre. O
destino que se anuncia é o desa expedición.

Cada expedición son as horas do cadro polas que pasa un mesmo bus. Cada hora impresa —ou enchida
pola cadencia— únese á do punto anterior que a estrada lle pon máis preto, e as paradas
intermedias quedan entre as dúas: así o erro queda acoutado polo tramo en vez de acumularse ao
longo de todo o percorrido. Máis alá do último punto horario xa non hai contra que comparar, e
manda o tempo de estrada. Cando o cadro lle dá ao tramo máis tempo ca a estrada, o bus agarda
nalgures e o cadro non di onde: as paradas do medio levan a hora máis cedo á que pode
pasar. Quen chega cedo agarda; quen chega tarde veo marchar.

**Unha hora á que non chega ningún bus é un bus que empeza alí.** Ás 07:15 a 2 sae de
Sindicatos, non da súa cabeceira oito minutos antes. E a última de moitas liñas remata antes do
final: a 4.2 das 22:45 deixa a xente na Ronda ás 22:47 e non chega ao hospital. O taboleiro
nomea ese final, o planificador non a ofrece máis alá, e a ficha da liña márcaa cun `*`.

Unir dous puntos non é gratuíto: unha liña cíclica imprime cada punto unha soa vez para toda a
volta, e a mesma rúa adoita ter un poste por sentido, así que dúas filas poden nomear paradas que
ningunha expedición visita nesa orde. O par compróbase: o oco impreso ten que ser positivo,
plausible como un tramo, e da mesma orde que o tempo medido por estrada. Un desaxuste de
ida/volta falla iso por decenas de minutos, e cae fóra.

Efecto medible: a 5.1 saíndo de Avda. Américas ás 17:00 chega a Ramón Ferreiro ás
**17:10**, como di o cadro.

O calendario distingue laborables, sábados e domingos/festivos, e admite ventás de
servizo que cruzan a medianoite.

---

## Planificador

`planTrips` en `src/utils/planner.ts` (a primeira opción é a resposta):

1. **Resolución** — texto libre, código de parada, punto de interese ou coordenadas GPS. O
   texto busca nas paradas, nos 28 sitios escritos a man, nos 2.179 importados e nas 798
   rúas, nesa orde agás cando unha rúa ou un sitio casa mellor ca calquera parada: «A
   Corredoira» ía a «Pintor Corredoira», a 10 km. Un nome escrito enteiro gaña a unha
   parada que só empeza igual («Rúa J» non é «Rúa de Juana Ibarbourou»), pero non a unha que
   empeza coas súas palabras: «A Ponte» segue sendo a parada do barrio, non un camiño de aldea.
   Unha rúa e un número son ese portal, se o Catastro o ten, ou o máis próximo do mesmo lado;
   pero unha parada escrita enteira segue sendo a parada: «Rúa Armórica 39» é o poste.
2. **Postes** — contan todos os que están a menos de 2 km de cada extremo, e nunca un que
   obrigue a camiñar máis para coller o bus que para chegar andando. De cada liña, **en cada
   sentido**, tómase o poste ao que se pode saír máis tarde e aquel desde o que se chega antes,
   polas horas do cadro: as expedicións dun día gardan todas os mesmos intervalos, así que é o
   mesmo a calquera hora.
3. **Opcións** — cada liña directa, do seu mellor poste ao seu mellor poste; todos os
   transbordos entre dúas liñas, no mesmo poste ou **entre dous postes a menos de 300 m** co
   paseo escrito no itinerario, co último primeiro bus que aínda enlaza; e sempre a opción de
   ir andando todo o camiño.
4. **Selección** — gaña a que chega antes, priorizando as liñas realmente en servizo. En
   caso de empate gaña a que leva menos tramos de bus: un cambio que non precisas segue
   sendo un cambio que podes perder. «En servizo» é no día da pregunta: un bus de mañá non
   o está, remate onde remate o paseo ata el.
5. **Tempos** — cada tramo en bus lese da expedición que se colle, co que respecta todos
   os puntos horarios oficiais do percorrido; os tramos a pé aplican un factor de rodeo
   de 1,35 sobre a distancia en liña recta a 75 m/min, e substitúense polo camiño real
   que calcula `walkRouter.ts` sobre a rede peonil que vai no propio paquete.
   **Mídense todas as opcións que se amosan**,
   non só a aberta, ou compararíaslas por estimacións e logo veríaas cambiar ao abrilas.
   **E mídense antes de amosar a resposta**, cun segundo de marxe para a primeira carga da
   rede peonil (se tarda máis, sae coa estimación e corríxese ao chegar). E, medidas,
   ordénanse outra vez coa mesma regra.

Regras que evitan suxestións absurdas ou perigosas:

- **Nunca a mesma liña dúas veces.** Baixar dun 5.1 para agardar por outro 5.1 non ten
  sentido: no mesmo sentido é literalmente o bus no que xa ías, e o traxecto directo
  existe sempre nese caso.
- **Unha tarxeta por combinación visible.** Dúas opcións coas mesmas insignias son a
  mesma viaxe para quen a le, aínda que difiran en poste, sentido do bucle ou rama rural
  (as catro liñas numeradas `11`). Gárdase a que chega antes.
- **Marxe de transbordo segundo a procedencia da hora.** Dous minutos abondan cando a
  chegada é oficial, porque as dúas puntas veñen do mesmo cadro; catro cando é
  interpolada. Pasarse de largo só empurra a suxestión ao seguinte bus, quedarse curto
  deixa a alguén na beirarrúa.
- **Cando saír da casa.** Cada opción amosa `HH:MM → ~HH:MM`, e a primeira é a hora de
  saír da orixe: a espera antes do primeiro bus pásase na casa, non na parada. Na parada
  quedan os mesmos dous ou catro minutos de marxe que se lle dan a un transbordo, e pola
  mesma razón.
- **Ordénanse por cando chegas, non por canto duran.** Coa saída libre de moverse as dúas
  cousas deixan de ser a mesma: o traxecto máis curto de Fonte dos Ranchos a HULA é un
  5ES de 22 minutos que sae ás 14:08, e preguntando ás 09:00 encabezaría a lista. O que se
  compara é a hora á que estás alí; entre dúas que chegan á vez gaña a que che come menos
  o día. En «chegar antes das» é ao revés: todas chegan a tempo, e gaña a que sae máis tarde.
- **Un bus máis ten que gañar algo.** Un bus no canto de andar, ou dous no canto dun, só se
  ofrece se chega cinco minutos antes ou aforra cinco de paseo: un cambio é outro billete e
  outro bus que se pode perder. Fronte a ir andando, se aforra menos de dez de paseo, eses cinco
  cóntanse despois de restar o que a viaxe dura de máis: agardar catro minutos para ir dous en bus
  aforraba cinco de 22 e chegaba despois. A que antes chega só lle deixa o sitio a esa máis sinxela
  ou ao paseo, nunca a outra que veña detrás dela. E entre dous postes no mesmo minuto impreso, o
  que menos fai andar.
- **Nunca unha soa parada en bus.** Medido sobre 2.254 tramos ao mediodía, un tramo
  dunha parada son 1,2 min de viaxe tras 5,3 de espera, fronte a un paseo de 5 min entre
  eses dous postes: custa o que custa andar. Os nove que si lle gañaban ao paseo aforraban
  entre 1 e 3 minutos, e en toda a rede ningún chegaba a catro. Un aforro así non
  sobrevive a un bus con retraso, e a diferenza do paseo non o controlas ti.
- **O paseo enteiro só lidera se gaña claro.** Ten que sacarlle cinco minutos ao mellor
  bus, e nunca encabeza por riba de 75 minutos: un paseo de tres horas non é unha
  suxestión, é unha broma. Por debaixo diso ofrécese igual, ordenado como calquera outra, e se
  ningún bus chega antes ca el, é sempre unha das catro que se ven.

Se ningunha combinación funciona, dise.

---

## Buscador

`src/utils/searchUtils.ts`, por puntuación de relevancia:

| Coincidencia | Puntos |
| :--- | ---: |
| Código ou identificador exacto | 1000 |
| Inicio do nome | 800 |
| Fronteira de palabra | 600 |
| Contido no nome | 400 |
| Contido no enderezo | 200 |
| Distancia de Levenshtein (erros de escritura) | 100 |

Normaliza tildes (NFD) e expande abreviaturas (`rda`→`ronda`, `avda`→`avenida`,
`sta`→`santa`, `pza`/`plz`→`praza`, …). A consulta escápase antes de construír a
expresión regular.

O buscador atopa paradas, liñas, sitios e rúas, os mesmos ca os campos de Ruta, e
tamén as pantallas da propia app polo seu nome: «tarifas» ou «avisos» abren a súa, porque a
WCAG (2.4.5) pide máis dun camiño a cada páxina dun conxunto. Os 28 sitios escritos a man van
diante polo seu nome, e unha rúa ou un sitio que Ruta entende doutro punto non sae na lista (unha
rúa longa que Ruta responde cun poste seu ten ese poste entre as paradas).

Un sitio ten dúas cousas que facer con el, e as dúas están na súa fila. A fila fai a da
pestana: no **mapa**, o mapa vai ata o sitio, pon un pin e abre a súa folla, co nome, a
parada máis próxima e o paseo ata ela, «Como chegar aquí» e un botón á parada. Nas outras
pestanas, Ruta, co sitio de destino. O botón ao lado fai a outra. Buscado no mapa, un sitio
levaba directo a Ruta.

---

## API REST

| Método | Ruta | Descrición |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Estado do servizo |
| `GET` | `/api/lines` | Todas as liñas |
| `GET` | `/api/lines/:id` | Unha liña |
| `GET` | `/api/stops` | Paradas, con `?q=` opcional |
| `GET` | `/api/arrivals/:code` | Próximas chegadas nunha parada |
| `GET` | `/api/routes/:lineId` | Percorrido en GeoJSON |
| `GET` | `/api/buses/scheduled-positions` | Onde debería ir cada expedición segundo o horario. **Non son vehículos observados** |
| `GET` | `/api/plan?from=&to=` | Cálculo de traxecto |
| `GET` | `/api/alerts` | Avisos do servizo (`?refresh=true` forza) |
| `GET` | `/api/paradas/:code/agora` | Os minutos que dá a páxina do operador detrás do QR dese poste |
| `GET` | `/api/fares` | Tarifas |
| `POST` | `/api/feedback` | Envío de erro ou suxestión ao buzón privado (`FEEDBACK_REPO` + `GITHUB_FEEDBACK_TOKEN`) |

Os QR dos postes apuntan á páxina do operador, non a este servidor.

---

## Tecnoloxías

React 19 · TypeScript 7.0 · Vite 8 · Tailwind CSS 4 · MapLibre GL 6 · Lucide React ·
Express 5 · vite-plugin-pwa · uqr · tsx · esbuild.

O escaneo de QR usa `BarcodeDetector`, nativo do navegador: sen dependencia externa. O QR que
leva as gardadas a outro móbil debúxao `uqr` (MIT, sen dependencias).

### Funciona sen conexión

A aplicación é unha PWA instalable. Todo o que calcula —horarios, chegadas, rutas—
execútase en local sobre datos empaquetados, así que unha vez instalada segue a
funcionar sen cobertura, que é xusto o que pasa nunha marquesiña. As teselas do mapa
cachéanse segundo se van vendo, trinta días e ata 600 ficheiros, e os avisos do servizo
pídense á rede e, se non responde, amósase a copia que vai coa build, coa hora á que se
tomou.

### Tamaño de descarga

A xeometría viaria, o renderizador do mapa e a rede peonil cárganse só cando fan falta.
`index.html` só pide catro cousas: o anaco de entrada, o anaco que este comparte co que
se carga despois (React vai nel, e pídese á vez, con `modulepreload`), unha folla de
estilos e o rexistro do service worker. O script que fixa o tema antes do primeiro
pintado vai inline, co seu hash na política de seguridade. O rexistro vai con `defer`, e unha comprobación da build
mira que ningún script que a páxina pide deteña o primeiro pintado.

E a build escribe un `.br` e un `.gz` ao lado de cada activo, que o servidor entrega cando
o navegador di que sabe lelos. Medido contra a build de produción:

| | sen comprimir | gzip | brotli |
| :--- | ---: | ---: | ---: |
| Anaco de entrada | 741 KB | 202 KB | **166 KB** |
| Anaco compartido, con React | 90 KB | 28 KB | **24 KB** |
| Folla de estilos | 68 KB | 14 KB | **12 KB** |
| `index.html`, coa primeira pantalla | 71 KB | 10 KB | **8 KB** |
| **Primeira carga** | **970 KB** | ~254 KB | **~209 KB** |
| Tipografía | 51 KB | — | 51 KB, en paralelo |
| Renderizador do mapa, co estilo e a paleta | 1.133 KB | 300 KB | 245 KB, ao abrir un mapa |
| Estilos do renderizador | 70 KB | 10 KB | 8 KB, ao abrir un mapa |
| Worker do renderizador | 538 KB | 154 KB | 127 KB, ao abrir un mapa |
| Xeometría viaria | 520 KB | 84 KB | 28 KB, ao abrir un mapa |
| Rede peonil con alturas | 1.288 KB | 448 KB | 398 KB, ao trazar o primeiro camiño a pé |
| Worker do planificador, coa súa copia de paradas, liñas, rúas e sitios | 415 KB | 100 KB | 79 KB, ao calcular a primeira ruta |
| Portais do Catastro | 464 KB | 128 KB | 87 KB, a primeira vez que se busca unha rúa cun número |

As cinco primeiras filas, medidas o 30 de novembro de 2026 (rolda 98), coa primeira pantalla
dentro de `index.html`; a mesma build sen ela daba 904, 246 e 203 KB de primeira carga. O resto,
medido o 21 de novembro de 2026 sobre a build da rede peonil refrescada (rolda 85), con
Vite 8.3.8 e MapLibre 6.19. As 798 rúas e os 2.179 sitios que atopa Ruta van no anaco de entrada e no
worker do planificador: sen eles, a build do 20 de novembro medía ~165 KB de primeira carga e
45 KB de worker. As medidas anteriores, do 31 de outubro (rolda 52) e do 2, o 19, o 20 e o 21 (rolda 82) de
novembro, están no rexistro. A dos portais, o 14 de decembro de 2026 (rolda 120): ese día
o anaco de entrada medía 0,8 KB en brotli máis ca sen eles, e o worker 0,1 KB. A xeometría,
o 28 de decembro (rolda 145). Un KB son 1.024
bytes, gzip ao nivel 9 e brotli á calidade 11. MapLibre non vai no anaco de entrada,
senón enteiro no do renderizador, que baixa ao abrir un mapa.
A instantánea de avisos tampouco: é un ficheiro á parte, `alerts.json`, e o motivo está
xusto debaixo.

A tipografía non leva columnas: o `woff2` xa vén comprimido e volver comprimilo non aforra
nada, así que a build nin o intenta. Son dous ficheiros e non oito —son fontes variables,
e o navegador instánciaas no peso que faga falta—, e van no propio sitio, non nunha CDN.
As oito caras que declara `fonts.css` cárganse ao arrancar (`main.tsx`). Cargadas cando
un texto as pedía por primeira vez, ese texto colocábase antes coa fonte de reserva e
movíase ao chegar a súa, e no executor de GitHub iso movía filas baixo un toque.

GitHub Pages comprime por si mesmo; `pnpm start` entrega o `.br` ou o `.gz` que a build
deixa ao lado de cada ficheiro.

**O que si baixa enteiro, en segundo plano.** «Só cando fan falta» describe o que a
páxina pide para pintarse; o service worker é outra cousa. Para que a app funcione sen
cobertura, na primeira visita garda **todo** o que a app usa —fóra quedan só as copias das
páxinas que son para os buscadores (as de castelán e inglés e as das liñas), `robots.txt`
e `sitemap.xml`—: 29 ficheiros distintos (o manifesto lista 33: catro iconas van dúas veces
e baixan unha), 4,90 MB sen comprimir, 1,42 MB en gzip e 1,16 MB en brotli, medidos sobre
`dist/sw.js` o 21 de novembro de 2026, sen esperar a que
se abra un mapa nin se trace un camiño. Non bloquea nada: vai detrás da primeira
pantalla, e a partir de aí cada anaco sae da caché. É o prezo de que o planificador e o
mapa vaian dentro do móbil, e está á vista aquí para que ninguén o tome por unha primeira
carga de ~200 KB.

E cando un despregue cambia os nomes deses ficheiros debaixo dunha páxina aberta, a
páxina que pide o mapa despois de publicado recarga unha soa vez en lugar de amosar «a
vista non se puido debuxar»; o service worker actualízase só e xa non ten os nomes
vellos. Só un despregue de código cambia nomes: Rollup nomea cada anaco polo seu contido e
polo dos que importa, así que a instantánea de avisos, que leva dentro a hora da lectura,
é un ficheiro á parte (`public/alerts.json`, uns centos de bytes ou poucos KB segundo os
avisos que leve, na precaché do service worker). Un refresco de avisos non renomea nada,
medido construíndo dúas veces coa hora cambiada.

### Rigor de tipos

`strict` está activado, con `@types/react` e `@types/react-dom` instalados: sen eles todo
JSX sería `any` e ningunha prop se comprobaría.

### Un só vocabulario visual

Cada cor, tamaño, espazo, canto, bordo, sombra, capa, duración e curva que debuxa a
interface ten nome, e o nome di para que serve, non canto vale: `tap` é o chan de 44 px,
`glass` o fondo translúcido dun control sobre o mapa, `move` os 200 ms dun cambio de sitio.
Están en `src/index.css`, 198 no bloque `@theme` (contados o 31 de outubro de 2026) e 32 cores de paleta con valor claro e
escuro; o mapa colle deles as cores e, da táboa `DRAW` de `palette.ts`, os números que
o renderizador quere. As escalas propias de Tailwind están borradas (`--*: initial`): unha clase
escrita contra un valor por defecto non xera nada en vez de traer de volta un valor que
ninguén escolleu.

Non queda ningún valor sen nome: unha comprobación de `pnpm run check:policy` compila cada
clase do código contra o tema sen resolver e falla en canto unha non le un `var(--…)`, e
tamén nun estilo en liña, nun número dunha capa, nunha cor escrita nunha cadea ou nun token
que xa non usa ninguén.

O que se repite é un compoñente ou unha clase (`.btn`, `.card`, `.tag`, `CloseButton`,
`Drawer`, `NameStack`…). Outra comprobación garda 42 sinaturas que só leva unha copia feita
a man, e catro máis dentro dun mesmo ficheiro, e di que usar no seu lugar. Como se chegou
aí, fusión por fusión e coa súa proba píxel a píxel, está na rolda 37 do rexistro de
probas; as variantes escollidas, en DECIDIDO.

### Seguridade

`pnpm audit` (19 de novembro de 2026): **ningunha vulnerabilidade coñecida**, nin nas 5
dependencias de produción nin nas 14 de desenvolvemento. O aviso baixo que daba o 31 de
outubro, `deepmerge` dentro de workbox-build, xa non sae, coa mesma 4.3.1 instalada.
Dependabot revisa semanalmente as dependencias e
mais as actions, e CodeQL o código en cada push a `main` e unha vez á semana.

**Content Security Policy.** `script-src 'self'` máis o hash do script do tema, sen
`unsafe-inline` nin `unsafe-eval`: ese é o único script en liña, os únicos workers son o
do renderizador do mapa e o do planificador, e sérvense desde esta orixe, non hai wasm, e o escáner QR usa o
`BarcodeDetector` do navegador en vez dunha librería. A única orixe remota
permitida é a da API, se a build leva unha: as teselas do mapa, as súas letras e as súas
iconas sérvense desde aquí, e a tipografía tamén (`font-src` é `'self'` a secas), así que abrir
un horario ou un mapa non llo conta a ninguén. buslugo.com tampouco está: só o servidor o
consulta, nunca o navegador.

A política escríbese unha vez en [`src/security/csp.ts`](src/security/csp.ts) e vai a
dous sitios, porque o despregue real é GitHub Pages e un aloxamento estático non envía
cabeceiras: **dentro da páxina**, inxectada ao construír, e **como cabeceira** para quen
o hospede el mesmo. Inxéctase ao construír e non no HTML fonte porque en `vite dev`
bloqueaba o websocket de recarga en quente, e ensanchar a política de produción para
admitir un socket de desenvolvemento sería facelo ao revés. `pnpm test` comproba que o
único script en liña da páxina construída é o que admite o hash, `audit:browser` que a
política que serve o servidor rexeita un script inxectado e `eval`, e `pnpm run
check:policy` que as orixes permitidas son exactamente as que lista `PRIVACY.md`.

**Límite de peticións.** 120 peticións por minuto e enderezo, 30 se son de planificación,
que é a única chamada que custa decenas de milisegundos. Devolve `429` con `Retry-After`.
Está en memoria e por proceso a propósito: dúas instancias detrás dun repartidor de
carga permitirían o dobre, e [o comentario que o di](src/security/rateLimit.ts) é o
sitio onde buscalo se algún día se replica. Detrás dun proxy inverso, como `SECURITY.md`
aconsella aloxalo, todas as peticións chegan do enderezo do proxy e o límite sería un só
para todo o sitio: `TRUST_PROXY=1` (un proxy diante) ou `TRUST_PROXY=loopback` di de quen
crer `X-Forwarded-For`, e cada visitante ten o seu. Sen el non se lle cre a ninguén.

**Integración continua.** Permisos mínimos por traballo (o de construír só le a árbore;
só o de despregar escribe en Pages) e `persist-credentials: false` no checkout, para que
o token non quede en `.git/config` durante o resto do traballo. Cada acción vai fixada ao
seu commit, coa versión ao lado: unha etiqueta pódese mover a outro código despois de revisada. O
traballo que ten o token de despregue corre `wrangler` desde un ficheiro de versións seu
(`worker/deploy/`), con todo o que leva debaixo fixado, e instálao nun paso sen o token.

**Scripts de instalación.** Ningunha dependencia executa un `postinstall` —que é onde
correría primeiro unha comprometida—, e `pnpm-workspace.yaml` declárao explícitamente en
`allowBuilds`. `esbuild` é a única que ten un script, e leva `false` porque non o precisa:
desde a 0.25 o binario da plataforma chega como dependencia opcional e o script só
comproba o que xa está. Comprobado con el saltado: `transformSync` funciona e `pnpm build`
produce `dist-server`. A seguinte dependencia que traia un script **detén a instalación**
ata que alguén decida.

A instalación bloqueada de CI é a comprobación: sen o axuste, co nome que tiña antes de
pnpm 11 (`onlyBuiltDependencies`) ou co marcador que pnpm escribe el só no canto de `true`
ou `false`, `pnpm install --frozen-lockfile` para con `ERR_PNPM_IGNORED_BUILDS`, sen máis
aviso. Probado nas tres. Nunha máquina con `ignore-scripts` na configuración global de pnpm
non para, porque alí non corre ningún script.

**Versións das dependencias.** `pnpm-workspace.yaml` fixa tamén `qs`, `fast-uri`,
`brace-expansion` e `serialize-javascript` por riba do seu aviso de seguridade. `qs` é con
quen express analiza a cadea de consulta de cada petición, antes de que a vexa ningunha
liña deste proxecto. Os outros tres chegan dentro de workbox-build e só len os nosos
propios ficheiros ao compilar. Todos levan tope superior a propósito: sen el `fast-uri`
resolvía a unha versión maior por diante da que pide o seu pai, que é xusto como un
arranxo de seguridade se converte nunha caída. A única excepción é `glob`, forzado á 14
aínda que workbox-build pide a 11, que o seu autor deu por obsoleta: o arranxo só está na
14, e o service worker construído con ela é idéntico byte a byte ao de antes. E `jake`,
que `ejs` trae só para a súa liña de comandos, quítase da árbore: nada aquí o executa, e
con el marcha unha `minimatch` vella. `deepmerge`, dentro de workbox-build e só ao
compilar, non se fixa: o seu aviso deixou de saír en `pnpm audit` sen cambiar de versión.

O servidor normaliza todo o que chega pola query string, devolve JSON en caso de erro en
lugar da páxina de erro de Express, limita o corpo das peticións a 32 KB e envía
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
`Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy`, e non `X-Powered-By`. Os
nomes que se interpolan en HTML nos globos do mapa escápanse. As lecturas de buslugo.com,
da lista do Concello e da páxina do poste non seguen redireccións. No navegador, o que
chega da API pásase pola mesma lectura ca a copia de cada hora: texto onde se espera
texto, e ligazóns só a buslugo.com e concellodelugo.gal. Unha API comprometida pode
equivocarse nos avisos, pero non romper a pantalla nin levar a outro sitio.

**Criptografía e postura post-cuántica.** Sen contas, contrasinais, analítica nin datos
persoais en tránsito ou servidor —todo o cálculo faise no navegador sobre horarios
públicos—, a exposición a *Harvest Now, Decrypt Later* (HNDL) é practicamente nula; a
única primitiva criptográfica do código é o SHA-256 en compilación e arranque de
`src/security/csp.ts` para o hash do script do tema na CSP. No transporte, GitHub Pages
(`urbanos-lugo.github.io`) serve ficheiros públicos baixo o seu TLS xestionado, mentres que
`worker/index.ts` en Cloudflare Workers xa emprega TLS híbrido `X25519MLKEM768` e
herdará automaticamente os certificados post-cuánticos de Cloudflare (*Merkle Tree
Certificates*) en 2027 sen cambios na aplicación. De cara a futuras ampliacións
([`SECURITY.md`](SECURITY.md#cryptography-and-post-quantum-posture)): se algún día se
engade **Web Push** ([máis adiante](#que-o-móbil-vibre-coa-aplicación-pechada)), deberá
deseñarse con **rotación de claves VAPID** (hoxe ECDSA P-256) sen acoplar o formato nin o
almacenamento por se o estándar evoluciona; e se se monta **backend propio** con base de
datos, historial, contas ou dominio propio, esixirase proxy inverso con **TLS 1.3 híbrido
`X25519MLKEM768`** (Cloudflare, Caddy ≥ 2.10 ou Nginx con OpenSSL ≥ 3.5 LTS), **claves e
tokens rotables con prefixo de versión** e **cifrado simétrico ≥ 256 bits** (p. ex.
AES-256-GCM ou ChaCha20-Poly1305) en copias de seguridade e sesións.

### Accesibilidade

`lang` do documento segue o idioma elixido, hai ligazón de salto ao contido e as filas
clicables son alcanzables co teclado.

O taboleiro de chegadas **non** é unha rexión `aria-live`: o tic de cada minuto move a
conta de todas as filas á vez, así que cada minuto anunciaría ata quince números soltos
—«4», «9», «14»— sen liña nin destino e sen maneira de calalo. O taboleiro lese cando se
quere, coma calquera lista; para que che avisen está a alarma.

**Teclado nos diálogos.** «Máis», os favoritos, o lector de QR, as follas de ⋯ e do filtro
de liñas, a ficha de parada no mapa e «Liñas e capas» son diálogos modais: Escape pecha, o foco entra ao abrir e volve
ao que os abriu ao pechar, e **Tab non sae deles**, porque `aria-modal` esconde a páxina
ao lector de pantalla, non ao tabulador. Todo pasa por un só hook, `useDialog`, e
`audit:browser` percorre «Máis» con Tab nos dous sentidos e péchao con Escape. Ao calcular unha ruta, o foco vai á resposta
—as tres cifras, ou a frase que di que non hai— en lugar de caer ao principio do
documento cando o formulario se prega debaixo do botón.

As filas da lista de liñas e as suxestións do planificador son botóns, non `div` cun
clic, e a sonda de
accesibilidade marca `cursor: pointer` sobre calquera cousa que non sexa interactiva. Os
tres mapas levan nome e controis no idioma da interface, porque o lenzo do mapa é unha
parada de tabulación e os seus botóns —o zoom, o compás, o × dun globo— saen en inglés se
ninguén llos traduce.

**Contraste.** A insignia dunha liña é texto branco sobre a cor da liña a 12 px, e o
número que leva é o único que hai que ler dun golpe de vista. As vinte e catro pasan o
mínimo de WCAG AA para texto pequeno (4,5:1): cinco van escurecidas o mínimo que pasa a
proba, entre un 10% e un 22%, mantendo o ton, e `pnpm test` non deixa entrar unha cor
ilexible.

**Obxectivos táctiles e tipografía.** WCAG 2.2 pide 24 px ou espazo arredor (2.5.8), e
cúmpreo todo o que se toca: `audit:browser` mídeo en cada estado. A barra desta casa é
máis alta, 44 px, e non chega a todo. Por debaixo quedan as ligazóns da atribución do
mapa (14 px, dentro dunha liña de texto), o
campo da hora do planificador e a súa etiqueta (32 px), o botón da liña e o × dentro do
globo dun bus (22 e 24 px), a caixa de «manter a pantalla acesa» (20 px, dentro dunha
etiqueta de 44) e, en inglés, o filtro «All» do mapa (35 px de ancho). E de noite, co
escritorio ao 400 % (320 × 256), as barras e o aviso nocturno deixan 25 px para o contido.
`audit:browser` lístaos en cada execución sen parar a CI, e ningún texto baixa de 12 px.
Os pines do mapa (28–32 px) quedan fóra a propósito: un pin de 44 taparía a rúa. Os puntos
das paradas tampouco medran, e nun ecrán táctil responden ata 12 px alén do seu bordo: 40 px
a zoom 15.

**Modo escuro e escala do sistema.** **O tema por defecto é o escuro**, e claro ou automático lémbranse só se se escollen:
isto lese de pé nun poste, moitas veces xa de noite, e un móbil en claro todo o día
non é unha opinión sobre como debe verse un cadro horario ás once. O script que o resolve
antes do primeiro pintado vai en liña na páxina, co SHA-256 dos seus bytes exactos na
política de seguridade (`src/security/themeInit.ts` é a única fonte das dúas cousas), e
`<html>` xa vén con `class="dark"`, así que non hai destello branco nin sequera sen
JavaScript. A escala tipográfica está en `rem` (12·15·19·23·29 px sobre unha
base de 16), así que o axuste de tamaño de letra do sistema operativo funciona en toda
a aplicación en lugar de quedar conxelado en píxeles. `prefers-reduced-motion` desactiva
transicións e animacións.

**O que devolve o dedo.** Unha lista que chega con forza ao seu final estírase un pouco contra el e volve,
coma as de Android, e o que se preme afúndese un instante. Safari xa estira as listas pola súa conta, e alí non se
engade nada. Vai nun só sitio para toda a app (`useTouchMotion.ts`).

**Tamaño do texto.** Axustes ten «Tamaño do texto»: Normal ou
Grande. Grande pon a raíz da páxina ao 125 % (`--root-text-large`, un paso da escala), e
como todos os tamaños e todas as áreas de toque están en `rem`, sobe a páxina enteira: o
corpo pasa de 15 a 18,75 px, medidos no navegador. Por ser unha porcentaxe, súmase ao axuste
de letra do navegador. Gárdase só se se escolle (`urbanos-lugo-text`), e o mesmo script do
tema o pon antes do primeiro pintado. Os puntos de corte son media queries en `rem`, que
miden sobre os 16 px iniciais e non sobre a raíz, así que un teléfono segue vendo o deseño de
teléfono.

**Texto grande.** Co texto ao 200 %, as marxes laterais deixan de crecer onde a pantalla
non ten sitio (`px-cap-*`: nunca máis do que miden nun teléfono de 320 px coa letra
normal), e onde un nome comparte fila cunha insignia ou cunha hora ten un mínimo en `rem`,
así que o outro baixa á liña seguinte en lugar de espremelo. Non hai `line-clamp` nin
`truncate` que corten nomes. `audit:browser` conta o texto que non se ve a 200 % sen que a
páxina se alargue, en todos os estados, os tres idiomas, a 320 px e co espazado do texto de
1.4.12: 0.

**Movemento.** O que se move é a interface, nunca un número. Os paneis entran polo bordo
ao que pertencen (no teléfono, as follas e a barra da viaxe por abaixo; no escritorio, os favoritos pola dereita),
os despregables abren coa frecha xirando, o control Próximas/Por liña leva un pulgar que
esvara, e a estrela, a campá e o tick confírmanse unha vez ao activalos. Todo en CSS,
só `opacity` e `transform`, e só de entrada: pechar segue sendo instantáneo, tamén nos
bloques que se pregan (o formulario de Ruta, «N opcións máis», o mapa da viaxe, o aviso
nocturno): o navegador pinta o primeiro cadro dunha transición no seu comezo, e un prego
animado deixaría a resposta un cadro debaixo do formulario aínda aberto. Cada un dura
entre 120 e 240 ms, tamén as confirmacións (o anel arredor de «Vou nesta» agarda 300 ms
antes de saír), e só un se repite: os puntos de «Calculando» mentres calcula. A marca da
seguinte parada en «Vou nesta» late dúas veces cada vez que cambia, e queda quieta. Á parte van os indicadores de espera, que duran o que dura
a espera: o oco do mapa latexa mentres carga, a icona da localización mentres busca e a
de actualizar xira mentres se sincronizan os avisos. Unha hora nunca se anima —un número que roda parece unha medición—;
a única excepción é a pantalla «Vou nesta», onde a conta ata un só bus roda ao cambiar
e a marca da seguinte parada late, porque aí a posición si vén do GPS. Con
`prefers-reduced-motion` non queda nada en movemento, e `audit:browser` compróbao. O latexo
é dúas veces e quieto porque WCAG 2.2.2 non deixa moverse máis de cinco segundos á beira
doutro contido sen un xeito de paralo.

**Estado anunciado.** Os conmutadores levan `aria-pressed` (vistas do taboleiro, capas
do mapa, filtros de liña, modo de hora, opcións de traxecto, saídas dunha liña, destinos
rápidos, tema, tamaño do texto, idioma e pestana de entrada) e a navegación usa
`aria-current="page"`.

**Conformidade con WCAG 2.2, niveis A e AA.** Os 55 criterios, un por un, en cada
pantalla e estado: claro e escuro, galego, castelán e inglés, teléfono e escritorio, só
teclado, texto ao 200 %, 320 px, espazado do texto, teléfono deitado, movemento reducido,
cores forzadas, sen rede, erros e baleiros: 260 medicións de 174 estados, 0 fallos en
Windows, e `audit:browser` é unha porta da CI, que o corre no executor de GitHub. Os traballos piden
`ubuntu-24.04` polo seu nome e non `ubuntu-latest`: outro sistema trae outras letras e
outro Chrome —ao 200 % a monoespazada do executor xa é máis ancha ca a de Windows—, e
cambialo é unha decisión con auditoría, non algo que pase un luns. A imaxe de 24.04 si se
renova soa cada semana, co seu Chrome: en novembro de 2026 unha levouno da 156 á 157 e as
viaxes fallaron no CI ata que as caras da fonte pasaron a cargarse ao arrancar (rolda 71
do rexistro).
«Arranxado» quere dicir que fallaba
e que agora o comproba algo que falla se volve. Do que unha máquina non pode oír, o lector
de pantalla de verdade, hai un guión para seguir a man:
[`docs/PROBA-lector-de-pantalla.md`](docs/PROBA-lector-de-pantalla.md).

| Criterio | Nivel | Estado | Por que, e como se sabe |
| :--- | :---: | :--- | :--- |
| 1.1.1 Contido non textual | A | Cumpre | As iconas van `aria-hidden` ao lado do seu texto, os botóns só de icona levan nome e os buses do mapa son imaxes co seu. O mapa base é un gráfico e o que di (paradas, liñas, horas) está en texto. axe e `audit:browser`. |
| 1.2.1, 1.2.2, 1.2.3 Multimedia gravada | A | Non aplica | Non hai son nin vídeo gravados. A cámara do lector QR é un visor mudo da cámara propia. |
| 1.2.4, 1.2.5 Multimedia en directo e audiodescrición | AA | Non aplica | Non hai son nin vídeo, en directo nin gravado, que subtitular ou describir. |
| 1.3.1 Información e relacións | A | Arranxado | A frecha entre orixe e destino das rutas recentes calaba: agora le «ata». As paradas da páxina dunha liña tiñan un nome que tapaba o «~ estimado». axe, `audit:browser`. |
| 1.3.2 Secuencia significativa | A | Arranxado | Na folla do mapa do teléfono os filtros debuxábanse enriba e líanse despois; sobre o mapa, o aviso dos buses ía antes das liñas debuxadas enriba del. `audit:browser` compara a orde do tabulador co sitio de cada cousa. |
| 1.3.3 Características sensoriais | A | Arranxado | Tres baleiros dicían «preme a estrela», e un lector de pantalla di «Gardar parada». Agora din as dúas cousas. `pnpm test`. |
| 1.3.4 Orientación | AA | Cumpre | `audit:browser` mide cada estado co teléfono deitado. |
| 1.3.5 Identificar o propósito dos campos | AA | Non aplica | Ningún campo pide datos de quen usa a app: son busca, código do poste e lugares dunha viaxe. |
| 1.4.1 Uso da cor | A | Cumpre | A liña leva sempre o número; oficial e estimado levan palabra e «~», e o estimado trazo descontinuo; o premido leva `aria-pressed` e recheo. `pnpm test` e `audit:browser`. |
| 1.4.2 Control do son | A | Cumpre | O único son é o dos avisos, tres pares de pitidos en menos dos 3 s do criterio. |
| 1.4.3 Contraste (mínimo) | AA | Arranxado | O × dos globos do mapa estaba en 4,19:1 en escuro. `audit:browser` mide cada texto en cada estado e tema; o máis xusto queda en 4,50:1. |
| 1.4.4 Cambio do tamaño do texto | AA | Arranxado | 147 textos cortados (`line-clamp`, `truncate`) ao 200 %; a pantalla da viaxe, 11 px máis ancha ca o seu desprazamento; e xa no bus, a fila dos minutos, a hora e «HORARIO OFICIAL» saía 106 px da tarxeta. No escritorio mídese co zoom do navegador; no teléfono, co texto só. |
| 1.4.5 Imaxes de texto | AA | Cumpre | Non hai: todo texto é texto. |
| 1.4.10 Reaxuste | AA | Arranxado | 52 textos cortados a 320 px. O mapa é contido en dúas dimensións, que o criterio exime. |
| 1.4.11 Contraste non textual | AA | Cumpre | O anel do foco mídese contra o que ten detrás en cada parada de tabulación. O filete dos controis (1,37:1) non conta: cada control se recoñece polo seu texto ou icona. O mapa é gráfico con información en texto. |
| 1.4.12 Espazado do texto | AA | Arranxado | 127 textos cortados co espazado do criterio. |
| 1.4.13 Contido ao pasar o rato ou co foco | AA | Arranxado | O nome dunha parada pechaba ao ir cara a el co rato e non pechaba con Escape; os resultados da busca e as suxestións non se ían con Escape nin ao marchar o foco. `audit:browser`, cun rato de verdade. |
| 2.1.1 Teclado | A | Arranxado | Os postes do mapa dunha parada só se alcanzaban co rato: agora son tamén unha lista. As liñas dun aviso quedaban nun *tooltip*. `audit:browser` tabula cada estado ata alcanzar todo. Os buses do mapa non son paradas de tabulación: o que din está na páxina da liña. |
| 2.1.2 Sen trampas para o teclado | A | Cumpre | Os diálogos reteñen o foco a propósito e pechan con Escape. `audit:browser`, en cada un. |
| 2.1.4 Atallos de teclado | A | Cumpre | Non hai atallos dunha tecla; as do mapa (frechas, + e −) só van co mapa enfocado. |
| 2.2.1 Tempo axustable | A | Cumpre | Non hai límites de tempo. |
| 2.2.2 Pausar, deter, ocultar | A | Arranxado | O latexo da seguinte parada en «Vou nesta» repetíase mentres duraba a viaxe, e a páxina non tiña como paralo (`prefers-reduced-motion` non conta). Agora late dúas veces, uns 4 s, cada vez que cambia a seguinte parada, e queda quieto. Os buses do mapa empezan ocultos e ocúltanse cun botón; os indicadores de espera rematan coa espera. `audit:browser`. |
| 2.3.1 Tres escintileos | A | Cumpre | Nada escintila: os únicos bucles son os tres puntos de «Calculando» e os indicadores de espera, que rematan coa espera, e a marca da seguinte parada en «Vou nesta» late dúas veces e para. |
| 2.4.1 Saltar bloques | A | Cumpre | Ligazón «Ir ao contido» e rexións. axe. |
| 2.4.2 Titulado das páxinas | A | Cumpre | Cada pantalla, parada e liña ten o seu título. `audit:browser`. |
| 2.4.3 Orde do foco | A | Arranxado | Un diálogo aberto devolvía o foco ao seu primeiro control cada vez que a páxina de detrás se repintaba (no mapa, cada 3 s); cada bus que saía reconstruía todas as filas seguintes do taboleiro e o foco ía ao principio da páxina; o globo dun bus reconstruíase baixo o foco; «Borrar» as rutas recentes, «Borrar» as paradas vistas hai pouco e a papeleira dun gardado no panel deixaban o foco na páxina; e o do punto 1.3.2. `audit:browser` e `pnpm test`. |
| 2.4.4 Propósito das ligazóns | A | Cumpre | axe; `audit:browser` le o destino de cada ligazón. |
| 2.4.5 Múltiples vías | AA | Arranxado | Cada pantalla só se alcanzaba pola navegación: agora a busca atópaas tamén polo seu nome. |
| 2.4.6 Encabezados e etiquetas | AA | Cumpre | `audit:browser` lista os títulos de cada estado; as palabras, no guión manual. |
| 2.4.7 Foco visible | AA | Arranxado | 73 controis non cambiaban ao recibir o foco: os campos de busca, as filas. `audit:browser` compara cada parada de tabulación antes e despois. |
| 2.4.11 Foco non tapado (mínimo) | AA | Arranxado | Os resultados da busca quedaban enriba do taboleiro, a barra da viaxe tapaba o último control, os buses caían baixo os botóns do mapa, a barra de pestanas tapaba o final da folla do mapa e o × do globo dun bus quedaba fóra da pantalla. `audit:browser`. |
| 2.5.1 Xestos do punteiro | A | Cumpre | O único xesto é o de dous dedos no mapa, e + e − fan o mesmo. |
| 2.5.2 Cancelación do punteiro | A | Cumpre | Nada actúa ao baixar o dedo: todo vai no `click`. |
| 2.5.3 Etiqueta no nome | A | Arranxado | 1.118 controis cun nome que non contiña o que mostraban: contas entre parénteses, números de liña, o botón do menú co número de avisos. `audit:browser` e axe. |
| 2.5.4 Activación por movemento | A | Non aplica | Nada responde a mover ou inclinar o teléfono. |
| 2.5.7 Movementos de arrastre | AA | Arranxado | O mapa só se movía arrastrando: agora un toque leva ese punto ao centro. `audit:browser`. |
| 2.5.8 Tamaño do obxectivo (mínimo) | AA | Arranxado | O × dos globos do mapa non chegaba aos 24 px. Por debaixo só quedan as ligazóns da atribución, dentro dunha liña de texto, que o criterio exime, e o que asoma por baixo das suxestións abertas de Ruta, que tamén exime por estar tapado polo que abriu quen le. |
| 3.1.1 Idioma da páxina | A | Cumpre | `lang` segue o idioma elixido, nos tres. `audit:browser`. |
| 3.1.2 Idioma das partes | AA | Arranxado | Os avisos citados de buslugo.com e do Concello están en castelán e non o dicían; o × dos globos chamábase «Close popup». Os nomes de lugar quedan como os publica o operador: nomes propios, que o criterio exime. |
| 3.2.1 Ao recibir o foco | A | Cumpre | O foco só abre as suxestións do propio campo. |
| 3.2.2 Ao recibir entradas | A | Cumpre | Escribir ou cambiar unha hora cambia o contido, nunca a pantalla. |
| 3.2.3 Navegación coherente | AA | Cumpre | As mesmas pestanas e o mesmo «Máis» en todas as pantallas, dunha soa lista (`navSections.ts`). |
| 3.2.4 Identificación coherente | AA | Cumpre | Os nomes saen dos dicionarios, unha chave por función. |
| 3.2.6 Axuda coherente | A | Cumpre | As vías de contacto —o código, avisar dun erro e o correo— están sempre no mesmo sitio de «Máis». |
| 3.3.1 Identificación de erros | A | Arranxado | Un código de poste que non existe dicíase só debaixo do campo: agora o campo é `aria-invalid`, o erro anúnciase e queda ligado a el. `audit:browser`. |
| 3.3.2 Etiquetas ou instrucións | A | Arranxado | O campo do código do poste non tiña nome. |
| 3.3.3 Suxestións ante erros | AA | Cumpre | Dun código que non existe non se pode saber cal se quería; o campo leva exemplos do formato e unha nota di onde está o código no poste. |
| 3.3.4 Prevención de erros | AA | Arranxado | «Borrar» as rutas recentes e as paradas vistas hai pouco non tiña volta: agora o mesmo botón di «Desfacer». Os gardados quítanse e volven coa mesma estrela, e no panel a papeleira pasa a dicir «Desfacer» mentres está aberto. Nada máis borra, envía ou compromete. `audit:browser`. |
| 3.3.7 Entrada redundante | A | Cumpre | Non hai procesos en varios pasos; o planificador lembra as últimas rutas. |
| 3.3.8 Autenticación accesible (mínima) | AA | Non aplica | Non hai contas nin acceso. |
| 4.1.2 Nome, función, valor | A | Arranxado | As saídas, os destinos rápidos e os filtros din agora se están premidos (`aria-pressed`); as frechas das saídas e o campo do QR tiñan nome. axe e `audit:browser`. |
| 4.1.3 Mensaxes de estado | AA | Arranxado | «Comprobar» os avisos non dicía que comprobaba nin que atopara; o erro do QR non se anunciaba; quitar un gardado no panel non dicía nada. `audit:browser` comproba cada mensaxe. |

4.1.1 (Análise) xa non está en WCAG 2.2. Por riba de AA, e sen que o criterio o pida, cores
forzadas (o modo de alto contraste de Windows): o premido, a pestana actual e o foco seguen
víndose, e `audit:browser` compárao cun control irmán.

---

## Tres idiomas

Galego, castelán e inglés. O inglés non é decorativo: por Lugo pasa o Camiño de
Santiago e boa parte de quen le en inglés está de paso dous días e non viu nunca a
rede, así que a redacción asume iso — "o código do poste" antes que "o QR", e "as horas
están calculadas" dito de fronte.

Os **nomes propios non se traducen**. "Rda. Muralla 56" é un enderezo de Lugo léase
no idioma que se lea, e quen vén de fóra ten que casar o que pon a pantalla co que pon
o poste e co que di o condutor.

### Un enderezo por idioma

O galego vive na raíz do sitio (`/`, `/linhas/`, `/mapa/`…), o
castelán en `/es/…` e o inglés en `/en/…`, cada un coas súas palabras (`/es/lineas/`,
`/en/lines/`, `/en/stops/`; `SLUGS` en `src/routes.ts`). Unha palabra doutro idioma
tamén abre a pestana, e a app reescribe o enderezo. Cada copia leva o `lang`, o título e a
descrición no seu idioma, a súa canónica e as outras dúas como alternativas (`hreflang`,
co galego como `x-default`), e `sitemap.xml` lista as dezaoito, as 72 páxinas das liñas e
as tres do HULA (abaixo). Así un buscador pode amosar a cada quen o resultado no idioma en que buscou.

O enderezo decide o idioma: unha ligazón compartida ábrese no idioma en que se copiou, e
cambiar de idioma en «Máis» ou no rail cambia o enderezo sen engadir un paso ao historial. Nun enderezo
sen prefixo vale a última elección, despois o idioma do navegador, despois o galego; un
buscador le sempre galego aí, porque non ten elección gardada e o seu navegador di inglés.
O título da pestana sae da mesma táboa ca o das copias (`src/seo.ts`), e o dunha liña
aberta, o da súa páxina, porque un buscador toma o título que pon a páxina ao correr. As
copias en castelán e inglés, e as das liñas, non van na precaché: sen rede, a navegación
cae en `404.html` e a app le o idioma e a liña do enderezo. Non en `index.html`, que leva a
primeira pantalla da portada (abaixo, en «Verificación») e a amosaría en calquera enderezo.

### Como está feito

Un dicionario por idioma en `src/i18n/`, sen librería. O galego é a fonte e os outros
dous están tipados contra el (`type Dict = typeof gl`), así que **unha chave que falte
ou sobre é un erro de compilación**, non un burato na pantalla.

O motor tamén escribe prosa ("sube á Liña 5.1 e baixa tras 25 paradas"), así que recibe
o idioma como parámetro en lugar de lelo dunha variable global. E as datas fórmanse con
`Intl` no idioma de quen le: os avisos gárdanse como instante ISO porque unha soa
descarga serve a todo o mundo.

`pnpm run lint` non compila se os tres dicionarios non teñen exactamente a mesma forma, e
`pnpm test` comproba que ningún valor está baleiro e que planificar o mesmo traxecto en tres idiomas dá tres textos
distintos — se non, o motor está ignorando o idioma.

---

## Móbil e escritorio

Non é un deseño estirado: son dous caparazóns sobre o mesmo código.

**Móbil.** Sen barra arriba nin logotipo: cada pantalla empeza pola súa primeira liña, e o
que se toca vai abaixo, ao alcance do polgar. Enriba das pestanas, unha cápsula co buscador
único (paradas, liñas, sitios, portais e as pantallas da app) e a ★ dos gardados, que abren
nunha folla desde abaixo; nada rola por debaixo dela, e un degradado suave marca onde remata
a pantalla. Ao escribir, as pestanas apártanse e
as filas soben desde o campo, co mellor resultado xusto ao seu carón: a tecla «Buscar» do
teclado abre esa fila, e «hula» e a tecla levan ao taboleiro cun toque e sen escoller nada;
cun teclado físico, ↓ e ↑ percorren as filas, aquí e nos dous campos de Ruta. O lector do QR
está en «Atopar unha parada», na portada, que é onde se está co poste diante, e no escritorio tamén ao carón
do buscador. Cinco destinos abaixo, de 60 px de alto: as catro pestanas e «Máis», unha folla
con Avisos, Tarifas, Axustes e o idioma. Lista ou detalle, nunca os dous apertados.

Cada pantalla pon a súa propia fila enriba das pestanas. No taboleiro, a lupa, «Próximas /
Por liña» e ⋯, cunha folla con Gardar, Mapa, Como chegar, Baixar aquí e Compartir; en Liñas, o
buscador de liñas, a ★ e o filtro («Todas», o nome do escollido ou «Filtros · 2»); na páxina dunha liña, a cápsula e ⋯ (Gardar,
Compartir, Ver percorrido no mapa); no mapa, a cápsula e «Liñas e capas», que leva os números
das liñas escollidas; en Ruta, ningunha: os dous campos da folla son a busca, e a cápsula deixaba
dous campos de texto a un polgar de distancia, o seu e o «A onde vas?». Nunca dous botóns de máis opcións xuntos. Toda folla
ten o seu botón de pechar á vista e péchase tamén co atrás e con Escape: arrastrar non é a
única maneira (2.5.7). Co teclado aberto, a app encóllese ao oco que el deixa
(en Chrome, `interactive-widget=resizes-content`, que o script da cabeceira só escribe alí
porque Safari se queixa de cada clave que non coñece; nos demais, medindo `visualViewport`), para que a cápsula quede enriba del. Isto só se proba nun teléfono de
verdade: `docs/PROBA-no-telefono.md`.

O atrás do sistema —o botón do navegador, o xesto de Android— pecha primeiro o que está
enriba («Máis», os favoritos, as follas de ⋯, o lector do QR, as follas do mapa, as filas da busca), sae
dunha parada, dunha liña ou dunha resposta antes de saír da pestana, e devolve cada
pantalla co desprazamento e os campos como se deixaron; unha recarga cae na mesma pantalla.
Cada pestana garda o que se deixou nela, e tocar outra vez a pestana na que se está leva á
súa primeira pantalla, sen ir á esquina de arriba polo «volver».

Non hai que rolar para facer o que se veu facer. O **mapa** vai primeiro e ocupa 62vh,
coa fila de filtros asomando por debaixo. Iso é nunha tableta, e só onde a tarxeta cabe,
polo menos 640 × 576 px; nun teléfono o mapa enche o oco entre as barras, tamén de lado.
Na **ruta**, o resumo —minutos,
saída, chegada— vai antes das alternativas e do mapa; ao responder, o formulario prégase
a unha liña co traxecto e os destinos rápidos retíranse, porque son para escoller, non
para ler unha resposta. A pantalla abre coa última ruta de quen le, ou baleira, e non
calcula nada ata que se preme «Calcular ruta»; en escritorio, a columna da resposta leva
mentres tanto o mapa da cidade.

Nun teléfono, a resposta ábrese coma unha folla sobre o mapa do traxecto co resumo e as opcións á vista, e sóbese para ler o itinerario paso a paso enteiro.

**Escritorio (`lg` en diante).** Rail esquerdo fixo cos catro destinos etiquetados e,
ao pé, avisos, tarifas, axustes e o idioma.
Paradas e Liñas son dous paneis con **scroll
independente**: escoller unha parada non che fai perder o sitio na lista. No planificador
o formulario queda fixo mentres o itinerario baixa ao lado; ata a primeira pregunta, ao lado está o
mapa da cidade: un clic nunha parada ou nun punto ofréceo como orixe ou destino, e arrastralo só o move. A orixe e o destino márcanse nel, A e B, en canto
quedan escollidos, e o mapa axústase para que se vexan os dous; a ruta segue sen calcularse ata «Calcular ruta». A barra inferior desaparece.
No **mapa** a páxina non baixa: o mapa enche o alto que queda, e os controis do lado
baixan sós, coas liñas nunha soa lista. Nunha xanela
máis baixa ca o chan do mapa, 380 px, volve baixar a páxina.
En **Liñas**, o buscador e os filtros van enriba da lista, á vista: «Todas / Hoxe / Agora» nun só
control, e os tipos, «Preto de min» e «Con avisos» préndense e apáganse cada un por si. En
**Avisos**, os de buslugo.com e os permanentes van un ao carón do outro, e **Axustes** vai en dúas
columnas. Baixo o rato, o que se pode premer cambia de bordo ou de ton.

---

## Despregue

### Nun aloxamento estático (GitHub Pages)

**A aplicación non precisa servidor.** Horarios, chegadas, planificador, mapa e busca
calcúlanse no navegador a partir dos datos empaquetados, así que todo son ficheiros
estáticos. `.github/workflows/deploy-pages.yml` publica en Pages en cada `push` a `main`
e por calendario, refrescando antes a copia dos avisos do servizo e, unha vez ao mes, as rúas do
mapa, que se publican só se están enteiras. O calendario di cada hora;
GitHub execútao cando pode, e na práctica foron entre cinco e sete veces ao día en setembro
de 2026 e catro o 7 e o 8 de outubro, con ocos de ata oito horas. Por iso a copia leva a
súa data en pantalla e deixa de contar incidencias ás doce horas.

Para activalo: **Settings → Pages → Source: GitHub Actions**. O workflow define
`BASE_PATH` co nome do repositorio para que as rutas apunten a
`https://<usuario>.github.io/<repo>/`. Un repositorio chamado `<propietario>.github.io` é o
sitio do seu propietario, servido na raíz, e o workflow constrúeo para a raíz el só. Con
dominio propio hai que cambiar ese paso para que exporte `BASE_PATH="/"` e o `SITE_URL` do
dominio: o paso calcula os dous el mesmo, así que poñelos como variables non chega.

Este repositorio é dese segundo caso: desde o 13 de outubro de 2026 chámase
`urbanos-lugo/urbanos-lugo.github.io` (antes `braisbrg/urbanos-lugo`), así que `BASE_PATH`
é `/` e o sitio está en `https://urbanos-lugo.github.io/`. O enderezo anterior,
`https://braisbrg.github.io/urbanos-lugo/`, dá 404 e non redirixe a ningures: o repositorio
que o servía xa non existe baixo ese nome, e unha páxina que o fixese redirixir só
serviría a quen aínda garde a ligazón. A `github.com/braisbrg/urbanos-lugo` si a redirixe GitHub ao
repositorio novo. As copias instaladas desde o enderezo vello, e o que gardaban
(favoritos, paradas recentes, tema, idioma), quedan na súa orixe e non pasan: instálase
de novo desde o enderezo novo.

A build escribe unha páxina en cada enderezo de pestana —`paradas/`, `linhas/`, `mapa/`,
`ruta/`, `avisos/`, `tarifas/`, `axustes/`— e deixa `404.html` detrás para todo o demais. Con só o
`404.html`, Pages **debuxaría** ben `/tarifas` pero respondería 404, e iso non é un
detalle: `sitemap.xml` anuncia esas seis rutas e un buscador descarta un enderezo listado
que responde 404, e as aplicacións onde se pegan os enlaces de «copiar ligazón» saltan a
vista previa cando ven un 404 — tirando xusto as etiquetas `og:` que existen porque eses
enlaces se comparten. Son sete copias de uns 6.770 bytes (medidos na build do 16 de decembro de 2026), e cada unha leva o seu título, a súa
descrición e a súa canónica (`src/seo.ts`). Cunha excepción: a raíz *é* a pestana de
paradas e `/paradas/` debuxa a mesma pantalla, así que `/paradas/` apunta á raíz como
canónica e non vai no sitemap, que queda en seis entradas por idioma, dezaoito en total.
`axustes/` tampouco vai: non é algo que se busque, así que leva `noindex` (`UNLISTED` en
`src/seo.ts`), pero ten páxina para que un enderezo gardado ou recargado non dea 404.
As pestanas son ligazóns (`<a href>`) que un rastrexador pode seguir, o sitemap e «copiar
ligazón» usan a barra final para non pasar polo 301 de Pages, e a `og:image` é o icono de
512 px. Os slugs saen de `src/routes.ts`, que é a única lista: dela len o enrutador, o
sitemap e a build.

**Cada liña ten a súa páxina**, `/linhas/1.4/`, `/es/lineas/1.4/`, `/en/lines/1.4/`: 24
liñas en tres idiomas, 72 copias máis, e o sitemap pasa de dezaoito entradas a noventa. As
buscas polo número dunha liña («horario bus 1.4 lugo», «línea 2») caían todas en
`/es/lineas/`, unha páxina para as 24. O slug é o id da
liña en ASCII (`1.4`, `5ds`, `11-igrexa-de-boveda`): catro liñas son un «11» no bus, e cada
unha ten o seu enderezo e o seu título. O título leva o número, e a variante do 11 detrás;
a descrición, o nome que o operador forma coas dúas cabeceiras, e nada que non estea no
cadro publicado. As filas da lista de liñas son ligazóns (`<a href>`), que é por onde un
rastrexador chega a elas sen depender do sitemap, e abrir unha liña escribe o seu enderezo,
que é o que se comparte. As ligazóns vellas, `?linea=`, seguen abrindo a liña, e o
enderezo pasa a ser o novo.

**E o hospital, a súa**, `/linhas/hula/`, `/es/lineas/hula/`, `/en/lines/hula/`, que deixa o
sitemap en 93: «horarios autobuses hula lugo» é das buscas máis repetidas e non había
páxina que a contestase. Leva todas as liñas que paran na entrada principal, coas horas ás
que chegan ou saen segundo o día, e o «~» nas que o operador non imprime para ese poste.
Desde ela vaise a Ruta co hospital de destino e ao taboleiro da parada para a volta;
chégase desde enriba da lista de liñas e desde a pregunta do HULA en «Tarifas e info».

O único que cambia sen servidor son os **avisos do servizo**: o navegador non pode ler
buslugo.com por CORS, así que se usa a copia que deixa a tarefa programada e
amósase **cando se tomou**. Todo o demais é idéntico, incluído o funcionamento offline.

Se despregas o servidor Express (`pnpm start`), os avisos pásanse a consultar en vivo:
unha resposta de buslugo.com gárdase media hora; unha lectura fallida, só o minuto de
espera entre peticións —na memoria do servizo e na caché de bordo do *worker*—, porque un
tempo de espera de seis segundos é un feito sobre un momento, non sobre a media hora
seguinte. E se o servidor tarda máis de dous segundos en dicir algo, a pantalla amosa
mentres a copia gardada, coa súa data.

### Devolverlle a Pages as dúas cousas que lle faltan

Só dúas pezas precisan servidor, e as dúas polo mesmo motivo: nin buslugo.com nin
`info.urbanoslugo.com` envían cabeceira CORS, así que o navegador ten prohibido lelas. Son
os **avisos en vivo** e os **minutos que o operador amosa detrás do QR do poste**. En Pages
non aparecen —a app cae na copia e dío—, pero non hai que mover o sitio para recuperalas:
abonda cun servizo pequeno que responda `/api/…`.

`worker/index.ts` é ese servizo. Non reimplementa nada: chama ás mesmas funcións de
`src/services/`, que só usan `fetch`, `Response`, `ReadableStream` e `TextDecoder`. Diante
delas pon a Cache API —trinta minutos para os avisos, un se a lectura fallou, vinte segundos
para unha parada, tamén se a súa páxina non se puido ler—, que é a que mantén preto de unha por xanela as preguntas que chegan ao
código, porque a caché en memoria dos módulos vive por illa. O teito que non depende de
cantas illas haxa pono o propio código, en cada unha: buslugo.com como moito unha vez por
minuto (a lista do Concello non a le), e a páxina do operador detrás do QR como moito 120
veces por minuto en total, pregunte quen pregunte e pola parada que sexa.

**Vai en Cloudflare Workers desde o 22 de novembro de 2026**, en
`https://urbanos-lugo-api.urbanos-lugo.workers.dev`. Antes estivo en Deno Deploy, que o 9 de
outubro de 2026 anunciou que pecharía seis meses despois; a copia de alí quedou uns días para
as páxinas cargadas antes do cambio, e despois apagouse. `.github/workflows/deploy-worker.yml`
desprega o paquete cando cambia algo do que está feito, e o sitio pregunta ao que nomee a
variable `API_ORIGIN`. O primeiro despregue en Cloudflare, a 1.8.0, lía todo
como inalcanzable: o seu `fetch` lanza un erro con `redirect: 'error'` antes de preguntar a
ninguén, e Deno non. Os servizos piden `manual`, e un 3xx é a lectura fallida que era. Non hai CLI que instalar nin sesión que iniciar nunha
máquina: o despregue ten o seu token nos segredos do seu ambiente, e **sen ese segredo
o traballo non fai nada e dío** —non deixa unha execución en vermello nun repositorio que
decidiu non montalo. Cloudflare pásalle os axustes ao `fetch`.

Volve a Cloudflare, de onde saíu en setembro de 2026 por dúas razóns. A primeira, a
telemetría da súa ferramenta de despregue, xa non conta: o despregue corre con
`WRANGLER_SEND_METRICS=false`. A segunda segue en pé: os **bloqueos por IP que LaLiga
obtén en España** caen sobre todo en rangos de Cloudflare en horas de partido, que é
exactamente cando alguén mira cando pasa o bus para volver á casa. Durante un bloqueo a app
non rompe —os avisos saen da copia de cada hora, coa súa data, e o bloque do QR non
aparece—, e as alternativas gratuitas eran peores no demais. Por que, e o plan B, en
[`docs/DECIDIDO.md`](docs/DECIDIDO.md).

Todo `src/` está escrito para un empaquetador, así que o workflow empaqueta antes con
esbuild, que xa está aquí por `server.ts`. `pnpm run worker:build` fai o mesmo en local, e
Cloudflare sobe ese mesmo ficheiro tal cal (`wrangler.toml`): o que corre alí é o que a
suite executa sen Node.

Fai falta, unha vez: unha conta de Cloudflare (o plan gratuíto abonda), o subdominio
`workers.dev` escollido no panel (*Workers & Pages*) antes do primeiro despregue, un token
de API feito co modelo *Edit Cloudflare Workers* como segredo `CLOUDFLARE_API_TOKEN` do
ambiente `cloudflare` —que en *Settings → Environments* só deixa despregar a `main`—, e o
identificador da conta como variable `CLOUDFLARE_ACCOUNT_ID`. O resto ponno o workflow en
cada despregue: `ALLOWED_ORIGIN` co enderezo do sitio (`https://<usuario>.github.io`,
derivado do dono do repositorio; para este, `https://urbanos-lugo.github.io`) — é o único
que poderá chamalo. Sen ese valor o worker responde sen cabeceira de CORS e o navegador
rexéitao: falla pechado, e tampouco garda esa resposta en ningunha caché, que a seguiría
servindo despois de posta a variable. Tamén `DEPLOY_SHA`, e `GET /api/version` devólveo:
«está xa o worker novo?» é un `curl`. A páxina leva o mesmo dato en `<meta name="build">`
cando a constrúe o workflow. A API queda en `https://urbanos-lugo-api.<subdominio>.workers.dev`.
Para activar o formulario de erros e suxestións sen conta (`POST /api/feedback`), basta
cun repositorio privado de buzón na variable `FEEDBACK_REPO` (p. ex. `urbanos-lugo/buzon`)
e o seu token *fine-grained* (`Issues: Read and write` só nese repo) como segredo
`GITHUB_FEEDBACK_TOKEN` no Worker de Cloudflare.

E na build do sitio, a variable de repositorio `API_ORIGIN` co enderezo do despregue. Iso
fai dúas cousas á vez: as peticións van alí en lugar de a carón da páxina, e ese mesmo
enderezo —só a orixe— engádese a `connect-src` na política. Unha build que nomea unha orixe
non pode falar con outra.

O limitador de peticións de `server.ts` non viaxa: isto non garda estado entre peticións.
O que si limita é a caché de arriba, que é a que protexe aos de fóra.

---

## Instalación

Precisa **Node 22 ou superior** e **pnpm**, que é o xestor que declara `package.json` e
o que usa a integración continua con `--frozen-lockfile`. `pnpm-lock.yaml` é o único
ficheiro de bloqueo do repositorio; instalar con outro xestor daría unha árbore distinta
da que se proba e se desprega.

**Navegadores.** O chan é o que Vite 8 compila por defecto —*Baseline widely available*:
Chrome e Edge 111, Firefox 114, Safari 16.4 (iOS 16.4, marzo de 2023)— e por baixo del a
app non promete nada. As pezas que ese chan non cobre degrádanse en vez de romper: manter a
pantalla acesa e `AbortSignal.timeout` pídense só se existen, a vibración é opcional, e sen
WebGL2 o mapa é un aviso e as listas din o mesmo. Está probado a fondo en Chromium (as ferramentas de
`tools/` diríxeno por CDP), e os estados do teléfono pasan tamén por WebKit, o motor de
Safari, na CI (`audit:webkit`, co WebKit de Playwright: máis novo ca o Safari que ten
a xente, e sen nada de iOS). Safari en iOS, que é a outra metade dos teléfonos de Lugo, e
Android próbanse a man, e probáronse nun iPhone e nun Android en novembro de 2026, co
guión de [`docs/PROBA-no-telefono.md`](docs/PROBA-no-telefono.md).

```bash
corepack enable && corepack prepare --activate
```

```bash
pnpm install
```

```bash
pnpm dev
```

Dispoñible en `http://localhost:3001`, e só nesta máquina: en desenvolvemento Vite serve
calquera ficheiro da árbore, tamén os que git ignora, así que non escoita na rede salvo que
se lle pida (`HOST=0.0.0.0 pnpm dev`, para probala nun teléfono da mesma wifi). Cun porto
ocupado dío e para; `PORT=3005 pnpm dev` escolle outro.

```bash
pnpm build
```

```bash
pnpm start
```

Non fai falla ningunha chave nin conta: os datos van no repositorio e a app funciona sen
conexión. `.env.example` só ten o porto e `TRUST_PROXY`, para cando hai un proxy diante.

---

## Rexenerar os datos

Só é necesario cando o operador cambia a rede.

```bash
pnpm data:fetch
```

Descarga as páxinas de liña e as fichas de parada (cacheadas en `.cache/`) e axusta cada
itinerario á rede viaria. A primeira execución tarda uns 15 minutos; as seguintes
reutilizan a caché e a xeometría xa calculada.

```bash
pnpm data:alerts
```

Toma unha copia dos avisos do servizo para o aloxamento estático. Execútao a tarefa
programada; a man só fai falta para probar.

```bash
pnpm data:amenities
```

Trae de OpenStreetMap os equipamentos de cada parada. Opcional: se o ficheiro non existe,
`data:build` simplemente deixa eses campos a `null`.

```bash
pnpm data:build
```

Agrupa os postes duplicados, resolve os identificadores oficiais, asigna zonas e escribe
`stops.json` e `lines.json`. Execútase en segundos e sen rede.

---

## Verificación

```bash
pnpm test
```

Comprobacións con asercións sobre o que xa estivo mal algunha vez: unicidade de
códigos, coherencia entre `stop.lines` e os itinerarios, xeometría que segue as rúas,
tramos non máis curtos ca a liña recta, ventás de servizo nocturnas, monotonía das horas
de paso, flota baleira fóra de servizo, puntos de interese preto da rede, traxectos
plausibles, que ningunha hora se amose sen dicir de onde vén, e que a pantalla da viaxe conte
paradas sen andar para atrás, soe unha vez por tramo e pregunte —non adiviñe— se se
perdeu o bus.

Cada unha naceu dun fallo real, e o comentario de arriba di cal. Que dous postes non
compartan punto; que a rede siga tendo
429 paradas, 24 liñas e 275 postes cun código impreso; que un nome que o operador
aínda imprime siga sendo buscable despois de fusionar; que un trazado feito coa ruta
dun coche o diga; e que ningún traxecto propoña coller o bus para unha soa parada.

Cinco delas percorren o planificador enteiro a catro horas distintas (punta da mañá,
tarde, despois do último bus e domingo) e esixen que ningún itinerario retroceda no
tempo, que ningún transbordo sexa imposible, que ningún repita liña e que as opcións
ofrecidas se distingan entre si. Outras dúas comproban que o cadro horario se reproduce
tal cal se publica.

Iso di que unha viaxe se sostén, non que sexa boa. Ata novembro de 2026 unha resposta de cada
seis chegaba cinco minutos ou máis despois do que podía, e ningunha comprobación o vía porque
ningunha tiña con que comparar fóra do planificador. `tools/stressRoutes.ts`, a terceira
varrida de `check:deep`, busca a mellor viaxe á parte, só coas horas do cadro, e ningunha
resposta pode chegar máis de cinco minutos despois ca ela nin facer saír un cuarto de hora antes.

`pnpm test` pasa ese ficheiro en varias copias á vez, unha por núcleo ata oito
(`TEST_JOBS` cambia o número). Cada copia percorre o ficheiro enteiro e só corre as
comprobacións que reclama primeiro, así que a que se atasca nunha lenta queda atrás e as
outras levan o resto; as que len unha mesma mostra cara van xuntas á mesma copia. Se unha
falla, as outras non empezan ningunha máis, e sae o nome da que fallou. Remata coas cinco
máis lentas. `pnpm exec tsx tools/test.ts` pásaa nun só proceso e en orde.

É o que espera cada cambio antes de saber se rompeu algo, así que se mide. O 21 de
novembro de 2026, nun equipo de 8 núcleos, mediana de tres pasadas alternas: de 122,6 s a
12,0 s (29,4 s nun só proceso), e `pnpm run check:deep` de 26,2 a 12,4 s. Sen quitar
ningunha comprobación: o planificador buscaba de novo os dous nomes de cada viaxe contra
os 3.431 nomes de paradas, rúas e sitios, desfacendo cada nome outra vez en cada busca (4,7 ms por
busca, 1,7 agora); tres comprobacións planificaban cada unha a mesma mostra; e a dos
paseos de horas planificaba 334 pares 1.602 veces, porque o seu paso volvía ao principio
despois de 417 paradas, e xulgaba seis casos distintos. Agora colle só pares que non se
poden andar en 75 minutos, e xulga 30.

```bash
pnpm reconcile            # contra as páxinas en disco
pnpm reconcile -- --fresh # volve baixar buslugo.com (~30 s)
```

Contrasta parada a parada o que publicamos contra **as mesmas páxinas que usa a xente**.
Non le `official-raw.json`: volve parsear o HTML do operador, porque comparar a saída dun
build contra a súa propia entrada intermedia sempre daría ben. Comproba a posición de cada
poste contra a súa propia páxina de parada en buslugo.com, a fusión de identificadores, o
itinerario de cada sentido, o nome, as liñas que anuncia cada parada e o cadro horario.
Con `--fresh-stops` volve ler tamén as 1.187 páxinas de parada (~20 min).

Estado a 28/12/2026, coas páxinas das liñas lidas ese día e as das paradas, do disco:

| Comprobación | Resultado |
| :--- | :--- |
| Posición fronte á páxina de cada parada | 1167 ids, desvío p50 **0 m**, p99 8 m, peor 37 m; fóra as seis que van onde di OSM |
| Postes que funden varios ids | 253, dispersión máxima **50 m** |
| Itinerarios (que paradas) | **0 diferenzas** |
| Itinerarios (en que orde) | **48/48** idénticos |
| Cadros horarios | **24/24** coinciden |
| Liñas que anuncia cada parada | **429/429** |
| Nomes | **429/429** usan un nome que o operador imprime |
| Fronte ás paradas levantadas en OSM | 425/429 a menos de 120 m (mediana **7 m**) |

As 4 restantes son postes rurais que ninguén cartografou en OSM; a peor, `A Brea`, está a
**0 m** da coordenada que publica o propio operador. E hai 9 postes que o operador nomea
de dous xeitos entre os seus propios ids (`A Tolda (UNED)` / `(Gasolinera)`): amósase o
maioritario.

**Onde a páxina está mal, contrástase o que se publica no seu lugar.** Son dezaseis sentidos, un nome
e un cadro (`tools/putRight.ts`), cada un con dúas fontes en [DATA.md](DATA.md), e `reconcile` aplícaos ao
que le antes de comparar: calquera outra diferenza, e calquera cambio da páxina, segue saíndo.

Na comprobación semanal do 26 de outubro de 2026 (`check-source.yml`, contra a web do
operador ese día) as cinco filas que alí se miran seguían igual: itinerarios sen
diferenzas, 47/48 na mesma orde (a volta da 5.1, coas tres paradas que son da ida),
24/24 cadros, 417/417 liñas e 417/417 nomes; os postes con dous nomes eran 9. As posicións,
as fusións e a comparación con OSM non se miden alí: piden as 1.187 páxinas de parada, vinte
minutos no servidor do operador, e só se len cando se sospeita que un poste se moveu.

**As cabeceiras non se tocan nunca**, aínda que o trazado levantado pase antes por outra
parada: a relación de OSM debuxa o bucle do hospital unha soa vez, á entrada, pero a ida
remata en `HULA (Ent. Principal)`, así que a volta empeza alí. `pnpm test` comproba que
cada sentido remata onde empeza o outro, en toda a rede.

```bash
pnpm reconcile:selftest
```

Estraga os datos a mala fe —move unha parada 200 m, quita unha doutro itinerario, ponlle
unha liña que non pasa, cámbialle unha hora, renoméaa— e esixe que **a comprobación feita
para cada fallo sexa a que o detecte**. Se outra sección salta no seu lugar, é que as dúas
miden o mesmo. Restaura os ficheiros pase o que pase. **Un verificador que sempre di que
todo está ben é indistinguible dun que non comproba nada.**

```bash
pnpm data:osm
```

Volve pedir os itinerarios a OSM e, de paso, lista os metros de cada ruta que caen sobre
vías pechadas a vehículos. Se algún día unha edición de OSM manda unha liña por unha
senda peonil, aparece aquí en vez de acabar calada no mapa.

```bash
pnpm validate:times
```

Canto do que se amosa é hora do operador e canto modelo: paradas suxeitas por horas
oficiais a ambos os lados fronte ás que quedan fóra, e canto se desvía o tempo de estrada
dos tramos que si se poden contrastar. É a medida do risco que leva un `~`.

```bash
pnpm calibrate:walking
```

Mide 120 camiños peonís reais contra a liña recta para fixar o factor de rodeo. En Lugo
vai de 1,03 a 2,38 con mediana 1,26, e o router camiña a 75 m/min. A dispersión é o dato:
a muralla, o río e o ferrocarril impoñen rodeos que ningunha constante predí, así que o
peor caso queda a uns 14 min escóllase o número que se escolla. Por iso se usa 1,35, por
enriba da mediana, e por iso o camiño real hai que **pedilo**, non calculalo.

```bash
pnpm data:audit
```

Informe lexible: cobertura, ficha por liña, **tramos sospeitosos** (desvío viario fronte
á liña recta superior a 4x, que adoita sinalar dous postes opostos da mesma rúa no mesmo
sentido), estado en vivo e taboleiro nas paradas máis conectadas.

```bash
pnpm lint
```

```bash
pnpm build && PORT=3002 pnpm start   # noutra terminal
pnpm run measure:browser             # start | board | second | map | typing | planner | session | ride
pnpm run audit:browser               # AUDIT_STATES / AUDIT_PASSES estreitan a pasada
pnpm run audit:journeys              # cada tarefa por cada entrada, nun teléfono pequeno e nun grande
pnpm run audit:webkit                # os estados do teléfono en WebKit (antes, unha vez: pnpm exec playwright-core install webkit)
pnpm run stress:network              # a API morta, con erro, lenta; e sen rede
BASE=http://localhost:3002 pnpm run visual:shoot antes/   # cada estado, fotografado
pnpm run visual:compare antes/ despois/ diferenzas/       # cada píxel que se moveu entre dúas builds
```

`visual:shoot` fotografa os estados de `audit:browser`, alcanzados igual, co reloxo parado:
nos dous temas, ao chegar e de arriba a abaixo do que rola, nun teléfono e nun escritorio
en galego, castelán e inglés, e outra vez nun teléfono de 320 px e co texto ao 200 %.
`visual:compare` compara dúas tandas cadro a cadro e escribe unha folla con cada píxel que
cambiou; unha tanda pode compararse con varias da build de antes, porque unha conta atrás en
segundos non dá dúas fotos iguais. Fotografar dúas veces a mesma build ten que saír limpo.

`audit:journeys` fai cada tarefa da app por cada xeito de chegar a ela —en frío, a app
instalada, a busca, o mapa, o QR do poste, unha ligazón compartida, o teléfono bloqueado e
volto a abrir— nun Android pequeno (360 × 640) e no iPhone máis grande (430 × 932), con toques
de verdade. Conta toques, teclas, desprazamentos, escollas, pantallas e o que tarda a app en
responder a cada paso; mide onde cae o dedo (o cuarto de arriba da pantalla é difícil cunha
man), o tamaño do que toca, se algo o tapa ou se move xusto antes do toque, e se se pintou
noutro sitio antes de quedar quieto (cadro a cadro, pola súa posición na páxina); se unha
pantalla dixo que estaba baleira e se encheu sen que ninguén tocase nada; e cun teclado
sobre o 41 % de abaixo da pantalla, se o campo e o que vén despois quedan á vista. Despois
volve: o atrás do sistema ten que desfacer a viaxe pantalla a pantalla, pechando primeiro o
que está enriba e co desprazamento e os campos como estaban, e só a última pulsación sae da
app; a app instalada, que non ten o botón do navegador, vólvese cos seus propios controis. Unha
recarga ten que caer na mesma pantalla, e un teléfono bloqueado dúas horas ten que amosar a
hora de agora ao espertar. As dúas pasadas de base van tamén dentro de `audit:browser`, e
con el na porta de CI. `JOURNEYS=full` engade castelán, inglés, o texto ao 200 %, o
teléfono de lado e sen rede; `JOURNEY_SHOTS=cartafol`, unha foto de cada paso.

Cada medida, das dúas ferramentas, pasa antes por unha mesma espera: ningún mapa visible sen
debuxar, nada á espera (`aria-busy`) onde se pide, e o que se move pousado. O que en 1,5 s non
pousou córrese ata o seu final, que é o que unha persoa ve un cadro despois: catro páxinas á vez
nunha máquina pequena, coma o executor de CI, dan poucos cadros, e unha medida a medio camiño
falla alí e pasa aquí. Ao final dise cantas animacións houbo que correr. Se a auditoría falla
en CI, garda a pantalla e os achados de cada estado e percorrido que falla no momento do
achado (`AUDIT_EVIDENCE=cartafol` fai o mesmo aquí), e `AUDIT_RUNNER=1` corre aquí coma o
executor: sen rato, en inglés, e Node e a páxina en UTC. En CI a auditoría vai en cinco partes á vez, cada
unha na súa máquina: os estados do teléfono en galego (124 s no executor, na CI de `develop`
do 31 de outubro de 2026), os do castelán e o inglés (139), os do escritorio (138), o que vén
despois —teclado, mapa, cores forzadas, movemento— (147) e os percorridos (133). Nunha soa
máquina son doce minutos (715 s, aquí, o mesmo día). Unha sexta parte, `audit:webkit`, pasa
os estados do teléfono por WebKit, o motor de Safari, preparados e respondidos igual: en cada
un ten que chegarse ao estado e aparecer o que ten que anunciar, sen ningún erro lanzado nin
escrito na consola e sen nada que saia polo lado (os 44 en 80 s no executor, na CI do 6 de
decembro de 2026). As medidas WCAG quedan en Chromium. É o WebKit de Playwright, construído da
rama principal de WebKit: máis novo ca o Safari que ten a xente e, en Linux, sen nada de iOS,
así que atopa o que o motor fai distinto, non o que lle falta a un Safari vello.
`checks`, o traballo que pide `main`, agarda por todas e só pasa cando pasan todas.

O que `pnpm test` non pode ver: un Chromium real, dirixido por `tools/cdp.ts`, acelerado
6× e con rede «Slow 4G», contra o sitio construído. `measure:browser` mide o que custa
arrincar en frío; abrir en frío a ligazón do QR dun poste ata a primeira saída na pantalla,
co reloxo da páxina nun mércores ás 13:30; en quente, co *service worker* xa instalado, que
é cada visita dunha app instalada; abrir o mapa, catro pasos de zoom e catro arrastres;
teclear no buscador e doce voltas entre pestanas; planificar, dende o toque en «Calcular
ruta» ata «Calculando» e ata a resposta pintada, co reloxo da páxina fixado nun mércores ás
13:30 —o botón pinta «Calculando» antes de que empece o plan, e o plan faise nun *worker*,
fóra do fío da páxina—; e un minuto de «Vou nesta» cun fix de GPS por segundo, contado polo
propio navegador. Cada cifra compárase co orzamento que ten escrito ao lado, co porqué,
tamén os bytes (260 KB en total, 250 antes do primeiro pintado) e o desprazamento de deseño
acumulado (CLS, 0,1).

**Medido o 31 de outubro de 2026** (rolda 52 do rexistro), tres voltas por medida e sen
nada máis correndo na máquina. En frío, 227 KB en total e 202 antes do primeiro pintado,
CLS 0,000; o QR dun poste pinta aos 2,7 s coa primeira saída xa dentro; en quente, o
primeiro pintado en 476–612 ms, 8 de 9 respostas do *service worker* e 0 KB pola rede. O
mapa: o primeiro debuxado en 2,4–3,8 s, o fío ocupado ao abrilo 1,5–2,1 s e a tarefa máis
longa 448–746 ms, catro pasos de zoom 212–771 ms e catro arrastres 0–58 ms, dentro do
orzamento. Planificar: o toque responde en 56–96 ms, por debaixo dos 0,2 s que son un INP
«bo»; chegando antes das 17:00, a resposta en 1,9–3,6 s co fío ocupado 473–933 ms (a medida
fai 6× máis lento o fío da páxina e quizais non o do *worker*: nun teléfono lento de verdade
o *worker* tamén é lento); e saíndo agora, 1,06–1,29 s en tres voltas seguidas, por riba do
orzamento de 1 s. Non era o código: alternando na mesma máquina e no mesmo cuarto de hora a
build de `62bc5b7`, a do 26 de outubro, e a de `45be8fd`, a de hoxe, saíron 548–1.182 ms e
542–802 ms. É unha medida que varía o dobre dunha volta a outra, e só vale alternando.

**A primeira pantalla**, medida o 30 de novembro de 2026 (rolda 98) cunha sonda á parte: o
«Slow 4G» de DevTools, CPU 4×, 412 × 823, un contexto illado e sen caché en cada carga, e un
servidor que serve `dist/` como GitHub Pages, só con gzip. En `/es/paradas/`, tres cargas
alternadas de cada: LCP 3.552–3.728 ms sen ela e 2.120–2.320 ms con ela, e CLS 0 en todas. O
elemento é o mesmo nas dúas, o texto de benvida da portada baleira: antes pintábao React cando
corría o anaco de entrada; agora vén no HTML (`src/firstScreen.tsx`) e vese en canto carga a letra.

E «Vou nesta», medido o 1 de novembro de 2026 (rolda 53): o punto do lector salta a cada
fix cando os fixes chegan seguidos, coma nun bus, e só se desliza despois dunha pausa de
dous segundos, así que a páxina pide 192 cadros por minuto e o fío queda ocupado 10,3–13,7
s por minuto. Segue por riba dos 5 s do orzamento, e o perfil di de que: o mapa
debuxándose no SwiftShader do navegador da medida, uns cinco cadros por segundo, que nun
teléfono fai a GPU. Con movemento reducido (medido o 31 de outubro) baixa a 4,4–5,2 s,
pero alí cambian máis cousas ca o punto. Quen abrira antes a pestana Mapa levaba ese mapa
detrás, agochado, viaxando a cada posición: 2.976 cadros por minuto na 1.17.1, e 488 desde
o 25 de decembro (rolda 140). `audit:browser` mide a app contra as WCAG 2.2 nos
niveis A e AA, estado por estado. Son cincuenta e oito estados —a portada baleira e a dunha
persoa con paradas gardadas, a busca con e sen resultados, o taboleiro (por hora, por
liña, a outra hora e aberto desde o QR), a súa folla de ⋯, «preto de min» con permiso e sen el, «Máis», os
favoritos, o lector de QR (aberto desde o botón ao carón do buscador e desde a portada con gardadas) e o seu erro, as liñas, o filtro de liñas e a folla de ⋯ dunha liña, o mapa cos buses e coa ficha dunha
parada, o planificador baleiro, coas suxestións abertas, planificado, coas rutas recentes
borradas, a outra hora, sen ruta e sen GPS, a viaxe agardando o bus e xa nel (o reloxo da
páxina pasa da saída e respóndese «Si, vou nel»), os avisos con incidencias, sen elas,
comprobando, co servidor caído, sen rede, co operador sen responder e cunha noite polo medio,
as tarifas, «Enviar un erro ou suxestión» enviado baleiro, e a noite na portada, nunha parada
e no planificador—, cada un alcanzado como o alcanza unha persoa, nun teléfono e nun
escritorio, en galego, castelán e inglés e nos dous temas. O reloxo da páxina vai fixado
(un martes ás 09:12, e ás 03:00 para a noite), as dúas respostas da API son fixtures e
calquera petición a outro servidor rexéitase no propio navegador: unha execución non le o
sitio de ninguén e dá o mesmo a calquera hora. En cada estado corre axe-core, todas as
regras WCAG 2.0, 2.1 e 2.2 de nivel A e AA, e as sondas da casa: o contraste de cada texto
(as cores en `oklch()` resólvense pintándoas nun lenzo, a opacidade herdada desconta, e o
texto tecleado e o *placeholder* dun campo mídense polo seu pseudoelemento); o nome
accesible de cada control, e que conteña as palabras que amosa (2.5.3, que axe deixa
fóra); os obxectivos de 24 px ou o seu espazo (2.5.8), e os 44 px que son o listón desta
casa, que se imprimen sen bloquear; o `lang`, un só `<h1>`, o título, a mesma navegación
na mesma orde (3.2.3), o que un estado ten que anunciar (4.1.3) e a consola en cada carga
fresca; o desbordamento lateral e vertical, do documento e de `<main>`, que é onde as
pantallas fan scroll; que ningunha caixa absoluta dun panel con scroll propio se coloque
contra `<main>`, que así fai scroll unha segunda vez; e o texto que non se ve —cortado
cunha elipse ou cun `line-clamp`, saíndo da súa caixa ou pasado do bordo— a 320 px de
ancho (1.4.10), co texto ao 200 %, que é o que fai o axuste «texto máis grande» dun móbil,
e no escritorio co zoom do navegador ao 200 % (1.4.4), e cos espazados de texto de 1.4.12.
Despois pulsa Tab de verdade por cada estado: o foco ten que verse (2.4.7), o contorno con
3:1 (1.4.11), sen quedar enteiro detrás doutra cousa nin fóra da pantalla (2.4.11), na
orde na que se debuxa (1.3.2, 2.4.3), e chegar a todo o que se pode enfocar sen quedar
atrapado (2.1.1, 2.1.2); nos diálogos, Tab non sae deles, o foco non se move só mentres
ninguén preme nada, e Escape pecha e devolve o foco ao que os abriu. Un estado de diálogo
sen o diálogo aberto é un achado. E o que un estado non amosa: os rótulos que o mapa amosa
ao pasar o rato teñen que quedar baixo o punteiro e irse con Escape (1.4.13), e o dunha
capa (un percorrido, unha parada) non abre co punteiro enriba dun bus ou dunha ventá. O
mapa ten que moverse sen arrastrar (2.5.7), un botón premido ten que verse premido coas
cores forzadas do sistema, con `prefers-reduced-motion` nada segue animándose, e a app ten
que debuxarse co axuste «non permitir que os sitios garden datos», que fai que ler
`localStorage` lance un erro. Sae con erro ante calquera achado WCAG, calquera estado que
non alcanzou e calquera comprobación que non demostrou nada. `stress:network` xoga o outro
lado de `stress:http`: non o servidor con carga, senón a pantalla cando a rede é o
problema, que nunha parada é o normal. Catro formas, coa pila de rede do propio navegador:
a API non contesta nunca, contesta 500, contesta seis segundos tarde, e non hai rede
ningunha nunha segunda visita. O listón: o taboleiro nunca espera pola API, a pantalla de
avisos nunca queda nunha lista baleira —que se le como «non hai incidencias»— máis dos
dous segundos que o *hook* concede antes de amosar a copia gardada coa súa data, unha
resposta tardía substitúe esa copia, e sen rede sae a copia que gardou o *service worker*
coa build e o taboleiro sae da caché. Medido o 31 de outubro de 2026: a copia aos 2.094 ms
coa API colgada e aos 128 con erro, a resposta tardía aos 4.013, a copia sen rede aos 55,
e o taboleiro en 2–171 ms. `measure:browser` e `stress:network` non son portas de CI: os
orzamentos son relativos á máquina. `audit:browser` si o é desde a rolda 31: o que mide
non depende da máquina, e corre sobre a build en cada push menos a `main` e en cada
proposta, sen rede ningunha (as outras orixes rexeitadas, a API con fixtures, o reloxo
fixado). `.github/workflows/measure.yml` execútaos os tres os luns e garda a saída como
artefacto, para que unha regresión non dependa de que alguén se lembre.

---

## Limitacións coñecidas

- **Non hai posición GPS real da flota.** Non existe fonte pública. Os vehículos que
  amosa o mapa son as expedicións do cadro horario situadas sobre o trazado: onde
  *debería* estar o bus, non onde está. A aplicación nunca di "en tempo real".
- **3 tramos de 1167 (0,3%)** teñen un desvío viario superior a 4x fronte á liña recta,
  é dicir: o camiño por rúa entre dúas paradas consecutivas é máis de catro veces a
  distancia en liña recta. Adoita significar que o itinerario lista os dous postes
  opostos da mesma rúa dentro do mesmo sentido (o bus tería que dar a volta), ou que
  hai sentidos únicos no casco histórico. `pnpm data:audit` lístaos un a un.
- **As coordenadas son as do operador, agás dezasete.** Dúas caían onde non hai poste:
  «Estda. Nova Santiago (Monte Segade)», cun pin a cinco metros da parada anterior da súa
  liña e a 1,1 km do poste do mesmo nome, e «Rúa Industria (Aula 9)», a 43 m do poste que
  se ve na rúa. As dúas toman a posición de OpenStreetMap e lévano escrito
  (`positionSource: "osm"`); os outros pares que o operador publica a menos de 30 m quedan
  como están, e `pnpm data:build` di cales son. Dez o operador lístaas sen
  coordenadas: catro da 13 en Rúa Venancio Senra e seis da 11 de volta de Calde. Catro teñen na páxina o pin
  doutra: «As Pedreiras» e «Opuesto Piscina Pedreiras» un para as dúas, e «Estda. Fonsagrada 102» e «(pista Castelo de abaixo)»
  cada unha o da outra. E «Xardín dos Conservatorios», da 2, só está no plano oficial. Todas van onde as ten
  OpenStreetMap, co mesmo nome e no percorrido da mesma liña. Un check garda que sexan esas dezasete.
- **Os festivos corren como domingos, e caducan cada ano.** Un festivo entre semana corre
  co cadro de domingos e festivos, que é o que imprime o operador. Os días van en
  `src/data/festivos.json`, por ano e coa súa fonte no DOG —o calendario laboral galego e
  os dous festivos locais de Lugo—, porque as substitucións cambian cada ano e non hai regra
  que os calcule. Hoxe están 2026 e 2027. Desde novembro, «Check the sources» falla cada
  luns mentres falte o ano seguinte, e `pnpm test` falla o 1 de xaneiro: o recordatorio é
  ruidoso a propósito. A pantalla di «hoxe é festivo» cando unha liña de laborables non
  circula por iso.
- **Tres sentidos debúxanse coa ruta dun coche**, non co itinerario levantado en OSM:
  a 3.2 nos dous sentidos e a 5.2 cara a Avda. Américas. A liña azul do mapa pode
  desviarse por onde o bus non pasa. As paradas e as horas seguen a ser as oficiais, e
  a ficha da liña dío cando é o caso.
- **Non hai liña nocturna fixa.** O operador non publica ningunha. Os reforzos de
  San Froilán, Noitevella e datas semellantes existen pero anúncianse como aviso puntual,
  sen cadro horario, así que a aplicación non inventa unha liña: cando non hai servizo,
  o aviso remite á sección de avisos, que é onde aparecerían.
- **Un poste polo que a liña pasa dúas veces** (a 3.1 e a 3.2 por Rda. Mercedes 53, a 6 por
  Avda. Magoi 92): o taboleiro e a ficha da liña teñen as dúas pasadas; Ruta, só a primeira. De
  15.192 viaxes desde ou ata as paradas a menos de 500 m deses postes, a segunda mellora 68.
- **Zonas de parada**: asígnanse por proximidade a uns puntos (os dos barrios, onde os pon OSM ou onde
  están o colexio, a rúa ou o poste que levan o nome) e suavízanse por veciñanza; a case 2 km
  de todos, «Rural». Non son lindes: arredor do 22% das paradas teñen algunha veciña a menos de 200 m nunha zona distinta,
  o normal nas fronteiras entre barrios.
- **Non hai historial de fiabilidade** («este bus non pasou»): necesita unha base de datos
  ([máis adiante](#historial-de-fiabilidade)).
- O cadro horario dá as saídas de cabeceira; as horas nas paradas intermedias son
  estimacións a partir do tempo de condución medido, non horas publicadas.

---

## Contribuír

O pouco que hai que saber está en [`CONTRIBUTING.md`](CONTRIBUTING.md): os datos son
xerados e non se editan a man, ningunha hora vai sen etiqueta, os textos van en tres
idiomas, cada arranxo deixa un check, e a documentación cambia no mesmo commit.

---

## Licenza

O **código** vai baixo licenza MIT — ver [`LICENSE`](LICENSE).

Os **datos non**. Os horarios e as tarifas son os da concesionaria (AULUSA, do Grupo Monbus),
lidos en buslugo.com, e a xeometría dos percorridos deriva de OpenStreetMap, que é ODbL. Cada conxunto ten as súas condicións
e a súa procedencia detallada en [`DATA.md`](DATA.md).

Este proxecto **non é un servizo oficial** e non está avalado por AULUSA, Grupo Monbus
nin o Concello de Lugo. É un lector dun cadro horario público.

Por iso as incidencias do repositorio [remiten aos contactos de Monbus](.github/ISSUE_TEMPLATE/config.yml)
todo o que sexa do servizo — un bus que non pasou, unha reclamación — e a OpenStreetMap
o que sexa dun trazado mal levantado. Aquí só se arranxa o que esta aplicación le mal.
Para un fallo de seguridade, [`SECURITY.md`](SECURITY.md).

**Contacto**: unha [incidencia no repositorio](https://github.com/urbanos-lugo/urbanos-lugo.github.io/issues/new/choose)
ou un correo a [urbanos-lugo@proton.me](mailto:urbanos-lugo@proton.me), para quen non ten
conta en GitHub. «Máis», na app, leva os dous.

Cartografía © OpenStreetMap contributors, teselas cortadas das de OpenFreeMap © OpenMapTiles.

---

## O que queda e ideas para máis adiante

### O que queda por facer

- **Un lector de pantalla de verdade nun teléfono**, VoiceOver e TalkBack, co guión de
  [`docs/PROBA-lector-de-pantalla.md`](docs/PROBA-lector-de-pantalla.md): a auditoría mide
  nomes, estados e orde, pero non como soan.
- **Unha páxina por parada**, á espera do que diga Search Console en decembro das páxinas
  de liña: se Google as indexa e se lles leva as buscas polo número.

### Ideas

Cousas avaliadas e aparcadas a propósito, coa razón, para que quen as retome saiba de
onde parte.

#### Tempo real colaborativo

Chegou a estar implementado e retirouse para manter o proxecto estático e sen servidor
que manter. A idea, tomada da app *Transit*: quen vai no bus comparte a súa posición e
serve a quen agarda máis adiante. É a única forma realista de ter tempo real nesta rede
mentres o operador non publique un feed.

O que se aprendeu montándoo, por se se retoma:

- **Nunca debe substituír o horario.** Amosábanse os dous, un ao lado do outro, co número
  de avisos que sosteñen a posición compartida. Así un dato falso confunde pero non tapa
  a información boa.
- **Filtros que si se poden facer**, porque temos xeometría viaria e horarios: rexeitar
  posicións a máis de 150 m da ruta real, e rexeitar calquera aviso dunha liña que a esa
  hora non ten ningunha expedición en curso. Máis límite por dispositivo e caducidade
  curta. Ningún demostra que quen envía vaia no bus — iso non se pode saber.
- **Privacidade**: sen conta nin identificador, só en memoria, caducidade de 2 minutos e
  coordenadas redondeadas.
- **Coste**: o patrón é escritura frecuente e lectura moi frecuente. A clave é **cachear
  o agregado** uns 15 s no CDN, co que só as escrituras chegan ao almacén e a cousa cabe
  nunha capa gratuíta.

Implicación: obriga a ter backend. Antes de retomalo, decidir se a función paga ese custo
operativo.

#### Liñas interurbanas no taboleiro

Quen agarda en Sindicatos tamén pode coller un autocar da Xunta desde a mesma beirarrúa,
e hoxe iso obriga a abrir a web do operador. **É factible**: comprobado que 129 das 417
paradas urbanas que había entón teñen unha interurbana a menos de 150 m, con emparellamentos claros
(`Rda. Muralla 56 (Sindicatos)` ↔ `Ronda da Muralla 56 (sindicatos)`). Tamén aparecen
ALSA e Renfe, nas estacións.

O que custa, medido:

- A fonte é o GTFS da Xunta que agrega [Transitous](https://transitous.org). A súa API
  **non serve** para isto: esixe unha cabeceira `User-Agent` con nome e contacto, e un
  navegador non pode poñela. A propia política remite a descargar o conxunto de datos.
- Ese ficheiro son **61,5 MB comprimidos** (127.784 viaxes, 22.386 paradas). Habería que
  descargalo nunha tarefa programada, descomprimilo (nova dependencia de build),
  filtrar `stop_times` ás ~217 paradas de Lugo e respectar `calendar` e `calendar_dates`
  para os días de servizo. A saída final serían unhas poucas miles de filas.
- Encaixa co resto do proxecto: build-time, sen dependencia en execución, e a aplicación
  seguiría funcionando sen conexión.

Non está feito porque é un pipeline novo comparable ao do urbano, non un engadido
pequeno. A decisión previa é se paga a pena manter esa descarga. E leva outra cousa
consigo: o GTFS trae **un poste por sentido, na beirarrúa**, que é o que faría falta para
que o mapa dixese o lado da rúa: hoxe os pins do operador marcan a calzada, non a beira.

#### Que o móbil vibre coa aplicación pechada

Hoxe os avisos («avisar 5 min antes», «avisarme antes de baixar aquí») só soan con la pantalla
aberta, e a interface dío en ámbar en canto se activa un. Non é unha limitación nosa:
**unha páxina web non pode espertarse soa a unha hora concreta.**

O que existe e o que non:

- **Web Push** (Service Worker + Push API + VAPID) funciona en Chrome, Firefox e Edge, en
  escritorio e Android; en iPhone só desde Safari 16.4 e **só se a aplicación se engade á
  pantalla de inicio**. Pero é *iniciado polo servidor* por deseño: alguén ten que enviar
  a mensaxe ao endpoint de push. Un aloxamento estático como GitHub Pages non pode.
- **Programar unha notificación local** para dentro de vinte minutos non ten API na web.
  Notification Triggers quedou en proba de orixe en Chrome e nunca se publicou. O
  Periodic Background Sync é só de Chrome/Android, esixe a app instalada e está limitado
  a intervalos de horas: non serve para avisar cinco minutos antes dun bus.

Así que só hai dous camiños, e o intuitivo é o caro:

| | Que fai falta | Onde funciona |
| :--- | :--- | :--- |
| Seguir sendo web | Un servidor mínimo que garde a subscrición e dispare á hora — a Raspberry Pi de abaixo, ou un cron sen servidor | Android e iPhone coa app na pantalla de inicio |
| Envoltorio nativo (Capacitor) | Nada máis: Android e iOS programan alarmas locais sen rede | Android e iPhone, tamén sen conexión |

Como os nosos tempos veñen dun cadro horario e non dun GPS, **a hora do aviso sábese de
antemán**. Iso é exactamente o que unha alarma local resolve sen servidor ningún, e é o
único que a web non deixa facer. Se algún día se fai, a mensaxe ten que levar a mesma
etiqueta de procedencia que a pantalla: un aviso que vibra é unha promesa máis forte ca
un número que alguén decidiu mirar. E se se opta por Web Push, cómpre deseñalo con rotación
de claves VAPID sen acoplamento de formato ([`Seguridade`](#seguridade)).

#### Historial de fiabilidade

"Este bus non pasou", con estatísticas por liña. Necesita base de datos de verdade
(persistencia, consultas, agregados). Non ten sentido en memoria: perderíase en cada
despregue, e rexistrar algo que se esvae sería outra forma de mentir. Se algún día se
monta backend, faise á vez que o anterior, cumprindo os requisitos de transporte híbrido
PQC, claves rotables con prefixo de versión e cifrado simétrico ≥ 256 bits descritos en
[`Seguridade`](#seguridade).

#### Un GTFS municipal

O de máis impacto e o menos técnico: o Concello concede o servizo e pode esixir que se
publique GTFS e GTFS-Realtime. Iso resolvería de golpe os datos e o tempo real, e o
proxecto está preparado para lelo ([Por que non se usa GTFS](#por-que-non-se-usa-gtfs)).

#### Unha páxina por parada

O que depende de nós para os buscadores está feito: título, descrición e canónica por
pestana e idioma, pestanas como ligazóns, `og:image`, datos estruturados, `robots.txt` e
sitemap na raíz do dominio, o sitio dado de alta en Search Console e en Bing, e desde a
1.7.10 cada liña co seu enderezo, nos tres idiomas. O paso seguinte sería o mesmo para as
429 paradas, e espera ao export de decembro: antes hai que ver se as páxinas de liña se indexan e
levan as buscas polo número. Hoxe, ademais, un rastrexador non chegaría ás paradas: na
páxina dunha liña non son ligazóns. Nada diso cambia as regras: ningún título prometerá
tempo real, e «non oficial» vai na descrición.

#### Un panel físico nunha Raspberry Pi

Unha pantalla no recibidor que diga «sae en 6 min, colle o abrigo». **É factible con moi
pouco**, porque a arquitectura xa o permite sen querelo: os datos son ficheiros JSON
estáticos e o motor (`schedule.ts`, `arrivals.ts`, `planner.ts`, `vehicles.ts`, `places.ts`) é TypeScript sen DOM nin
dependencias de navegador. Unha Pi con Node importa exactamente o mesmo código e calcula
en local; `estimateWalk` máis `getArrivalsForStop` dan «cando saír da casa» nunhas trinta
liñas. Sen API, sen servidor propio, e segue funcionando se cae a rede.

O que falta non é código, é compromiso: publicar as URLs dos datos como **interface
estable** e documentala, para que un aparello aí fóra non rompa cada vez que se cambia a
forma dun JSON. Iso e un exemplo mínimo que sirva de referencia.

Vai a última de todas a propósito: aproveita todo o traballo feito, pero non lle serve a
ninguén que non teña unha Pi.
