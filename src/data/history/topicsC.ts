import { T, mc, vf, type HistTopic } from './types';

/** Bloques 6 y 7: Perú Republicano, siglos XIX, XX y XXI (temas 51–78). */
export const TOPICS_C: HistTopic[] = [
  T(51, 6, 'Primer Militarismo', '1827 – 1872',
    'Tras la independencia, los militares que lucharon en Ayacucho se disputaron el poder con golpes de Estado. Hubo inestabilidad, muchas constituciones y gobiernos como los de La Mar, Gamarra, Orbegoso y Salaverry.',
    [],
    [
      mc('¿Qué caracterizó al Primer Militarismo?', 'Caudillos militares e inestabilidad política', 'Gobiernos civiles estables', 'La riqueza del salitre', 'La ocupación chilena'),
      vf('Los «mariscales de Ayacucho» fueron militares que gobernaron tras la independencia.', true)
    ]),
  T(52, 6, 'La Confederación Perú-Boliviana', '1836 – 1839',
    'El mariscal Andrés de Santa Cruz unió al Perú (en dos Estados) con Bolivia. Chile y Argentina la vieron como amenaza; las Expediciones Restauradoras la disolvieron tras la batalla de Yungay (1839).',
    [['Inicio de la Confederación Perú-Boliviana', 1836], ['Batalla de Yungay', 1839]],
    [
      mc('¿Quién impulsó la Confederación Perú-Boliviana?', 'Andrés de Santa Cruz', 'Ramón Castilla', 'Agustín Gamarra', 'Simón Bolívar'),
      mc('¿Qué batalla disolvió la Confederación en 1839?', 'Yungay', 'Ayacucho', 'Junín', 'Arica')
    ]),
  T(53, 6, 'La Era del Guano', '1845 – 1872',
    'La venta de guano a Europa como fertilizante dio grandes ingresos al Estado (Contrato Dreyfus, 1869). Jorge Basadre la llamó «Prosperidad Falaz»: el despilfarro y las deudas llevaron a la bancarrota.',
    [['Contrato Dreyfus', 1869]],
    [
      mc('¿Cómo llamó Jorge Basadre a la Era del Guano?', 'Prosperidad Falaz', 'Patria Nueva', 'República Aristocrática', 'Reconstrucción Nacional'),
      vf('El guano se vendía en Europa como fertilizante.', true)
    ]),
  T(54, 6, 'Segundo Gobierno de Ramón Castilla', '1855 – 1862',
    'Ramón Castilla abolió el tributo indígena y liberó a los esclavos afrodescendientes. Promulgó la Constitución de 1860, la de mayor vigencia en la historia del Perú, e impulsó la navegación amazónica.',
    [['Castilla abolió la esclavitud', 1854], ['Constitución de 1860', 1860]],
    [
      mc('¿Qué presidente abolió la esclavitud y el tributo indígena?', 'Ramón Castilla', 'Manuel Pardo', 'Nicolás de Piérola', 'José Rufino Echenique'),
      vf('La Constitución de 1860 fue la de mayor vigencia en la historia del Perú.', true)
    ]),
  T(55, 6, 'La Guerra contra España', '1865 – 1866',
    'España ocupó las islas Chincha en 1864. El Perú formó la Cuádruple Alianza con Chile, Bolivia y Ecuador y expulsó a la flota española en el Combate del Dos de Mayo (1866) en el Callao, donde murió José Gálvez.',
    [['Ocupación española de las islas Chincha', 1864], ['Combate del Dos de Mayo', 1866]],
    [
      mc('¿Qué combate expulsó a la flota española en 1866?', 'El Combate del Dos de Mayo', 'El Combate de Angamos', 'El Combate de Iquique', 'La batalla de Yungay'),
      mc('¿Qué ministro murió en el Combate del Dos de Mayo?', 'José Gálvez', 'Miguel Grau', 'Francisco Bolognesi', 'Manuel Pardo')
    ]),
  T(56, 6, 'Primer Civilismo', '1872 – 1876',
    'Manuel Pardo fundó el Partido Civil y fue el primer presidente civil electo. Enfrentó la crisis del guano, nacionalizó el salitre, impulsó la educación y firmó la alianza defensiva con Bolivia (1873).',
    [['Manuel Pardo asume la presidencia', 1872], ['Tratado de Alianza Defensiva con Bolivia', 1873]],
    [
      mc('¿Quién fue el primer presidente civil electo del Perú?', 'Manuel Pardo', 'Ramón Castilla', 'Nicolás de Piérola', 'Augusto B. Leguía'),
      vf('Manuel Pardo fundó el Partido Civil.', true)
    ]),
  T(57, 6, 'Guerra del Pacífico: causas', '1879 – 1883',
    'Chile y capitales británicos querían las salitreras de Atacama (Bolivia) y Tarapacá (Perú). El detonante fue el impuesto de 10 centavos de Bolivia; Chile declaró la guerra al Perú y Bolivia el 5 de abril de 1879.',
    [['Chile declara la guerra al Perú y Bolivia', 1879]],
    [
      mc('¿Qué recurso causó la Guerra del Pacífico?', 'El salitre', 'El guano', 'El caucho', 'El petróleo'),
      vf('Cuando empezó la guerra, el Perú estaba en bancarrota.', true)
    ]),
  T(58, 6, 'Etapas de la Guerra con Chile', '1879 – 1883',
    'Grau murió en Angamos (1879) con el Huáscar; Bolognesi defendió Arica (1880); Lima fue ocupada (1881) y Cáceres resistió en La Breña. El Tratado de Ancón (1883) cedió Tarapacá a Chile.',
    [['Combate de Angamos', 1879], ['Batalla de Arica', 1880], ['Ocupación de Lima', 1881], ['Tratado de Ancón', 1883], ['Tacna vuelve al Perú', 1929]],
    [
      mc('¿Quién comandaba el monitor Huáscar?', 'Miguel Grau', 'Francisco Bolognesi', 'Andrés A. Cáceres', 'Alfonso Ugarte'),
      mc('¿Quién dirigió la resistencia de La Breña en la sierra central?', 'Andrés Avelino Cáceres', 'Miguel Iglesias', 'Nicolás de Piérola', 'Francisco Bolognesi')
    ]),
  T(59, 6, 'Reconstrucción Nacional', '1883 – 1899',
    'El país quedó arruinado. Cáceres firmó el Contrato Grace (1889): los ferrocarriles pasaron a la Peruvian Corporation a cambio de cancelar la deuda. Luego Piérola modernizó el Estado y creó la Libra Peruana de Oro.',
    [['Contrato Grace', 1889], ['Gobierno de Nicolás de Piérola', 1895]],
    [
      mc('¿Qué contrato cedió los ferrocarriles a cambio de cancelar la deuda externa?', 'El Contrato Grace', 'El Contrato Dreyfus', 'El Tratado de Ancón', 'El Acta de Talara'),
      vf('Nicolás de Piérola creó la Escuela Militar de Chorrillos.', true)
    ]),
  T(60, 7, 'República Aristocrática', '1899 – 1919',
    'Gobernó una élite agroexportadora (azúcar, algodón) y minera, el civilismo. Surgió el movimiento obrero y, tras grandes huelgas, se logró la jornada de 8 horas en 1919.',
    [['Jornada laboral de 8 horas', 1919]],
    [
      mc('¿Qué conquista laboral se logró en 1919?', 'La jornada de 8 horas', 'El voto femenino', 'El Seguro Social', 'La Reforma Agraria'),
      vf('En la República Aristocrática gobernó una élite agroexportadora.', true)
    ]),
  T(61, 7, 'Acontecimientos Mundiales del Siglo XX', '1901 – 2000',
    'El siglo XX tuvo la Revolución Mexicana (1910), la Revolución Rusa (1917), el Crack de 1929, los totalitarismos, dos guerras mundiales, la era espacial y la revolución informática.',
    [['Revolución Mexicana', 1910], ['Revolución Rusa', 1917], ['Crack bursátil', 1929]],
    [
      mc('¿En qué año fue la Revolución Rusa?', '1917', '1910', '1929', '1939'),
      vf('El Crack bursátil de 1929 desató una gran crisis mundial.', true)
    ]),
  T(62, 7, 'La Primera Guerra Mundial', '1914 – 1918',
    'La Triple Entente (Francia, Reino Unido, Rusia y luego EE. UU.) venció a las Potencias Centrales. Terminó con el Tratado de Versalles (1919). El Perú rompió con Alemania por el hundimiento de la barca Lorton.',
    [['Inicio de la Primera Guerra Mundial', 1914], ['Tratado de Versalles', 1919]],
    [
      mc('¿Qué tratado puso fin a la Primera Guerra Mundial?', 'El Tratado de Versalles', 'El Tratado de Ancón', 'El Tratado de Tordesillas', 'El Protocolo de Río'),
      mc('¿Por qué el Perú rompió relaciones con Alemania en 1917?', 'Por el hundimiento de la barca Lorton', 'Por la ocupación de las islas Chincha', 'Por el conflicto de Leticia', 'Por el Contrato Grace')
    ]),
  T(63, 7, 'El Oncenio de Leguía', '1919 – 1930',
    'Augusto B. Leguía gobernó once años con su «Patria Nueva»: modernizó Lima con préstamos de EE. UU. y firmó el Tratado de Lima (1929), con el que Tacna volvió al Perú. En esos años nacieron el APRA y el Partido Socialista.',
    [['Inicio del Oncenio de Leguía', 1919], ['Fundación del APRA', 1924], ['Tratado de Lima con Chile', 1929]],
    [
      mc('¿Quién fundó el APRA?', 'Víctor Raúl Haya de la Torre', 'José Carlos Mariátegui', 'Augusto B. Leguía', 'Luis M. Sánchez Cerro'),
      mc('¿Cómo llamó Leguía a su proyecto de gobierno?', 'Patria Nueva', 'Prosperidad Falaz', 'Hechos y no palabras', 'Reconstrucción Nacional')
    ]),
  T(64, 7, 'El Tercer Militarismo', '1930 – 1939',
    'Sánchez Cerro derrocó a Leguía y promulgó la Constitución de 1933; hubo gran violencia con el APRA. Óscar R. Benavides creó el Seguro Social Obrero y construyó la Carretera Panamericana.',
    [['Constitución de 1933', 1933]],
    [
      mc('¿Quién derrocó a Leguía en 1930?', 'Luis M. Sánchez Cerro', 'Óscar R. Benavides', 'Manuel Prado', 'Manuel A. Odría'),
      vf('Óscar R. Benavides creó el Seguro Social Obrero.', true)
    ]),
  T(65, 7, 'La Segunda Guerra Mundial', '1939 – 1945',
    'El Eje (Alemania, Italia y Japón) luchó contra los Aliados (Reino Unido, URSS, EE. UU.). Murieron más de 60 millones de personas. El Perú, con Manuel Prado, se alineó con EE. UU. y declaró la guerra al Eje en 1945.',
    [['Inicio de la Segunda Guerra Mundial', 1939], ['Fin de la Segunda Guerra Mundial', 1945]],
    [
      mc('¿Qué países formaban el Eje?', 'Alemania, Italia y Japón', 'Reino Unido, Francia y Rusia', 'EE. UU., URSS y China', 'Alemania, Austria y Turquía'),
      vf('El Perú se alineó con Estados Unidos durante la Segunda Guerra Mundial.', true)
    ]),
  T(66, 7, 'Crisis Política y Social', '1939 – 1968',
    'Bustamante y Rivero decretó las 200 millas marinas (1947). Odría gobernó ocho años y dio el voto a la mujer (1955). Hubo gran migración andina a Lima y Belaúnde construyó la Carretera Marginal.',
    [['Protocolo de Río de Janeiro', 1942], ['Decreto de las 200 millas', 1947], ['Voto femenino', 1955]],
    [
      mc('¿En qué gobierno se otorgó el voto a la mujer?', 'Manuel A. Odría', 'Fernando Belaúnde', 'José Luis Bustamante y Rivero', 'Manuel Prado'),
      mc('¿Quién decretó las 200 millas marinas en 1947?', 'José Luis Bustamante y Rivero', 'Manuel A. Odría', 'Juan Velasco Alvarado', 'Óscar R. Benavides')
    ]),
  T(67, 7, 'Mundo de 1945 al 2000', '1945 – 2000',
    'La Guerra Fría enfrentó a EE. UU. (capitalismo) y la URSS (comunismo). Se creó la ONU (1945), hubo descolonización y carrera espacial. La caída del Muro de Berlín (1989) y el fin de la URSS (1991) abrieron la globalización.',
    [['Creación de la ONU', 1945], ['Revolución Cubana', 1959], ['Caída del Muro de Berlín', 1989], ['Disolución de la URSS', 1991]],
    [
      mc('¿Qué potencias se enfrentaron en la Guerra Fría?', 'Estados Unidos y la Unión Soviética', 'Alemania y Francia', 'China y Japón', 'Reino Unido y España'),
      vf('El Muro de Berlín cayó en 1989.', true)
    ]),
  T(68, 7, 'Gobierno Revolucionario de las FF. AA.', '1968 – 1980',
    'Juan Velasco Alvarado hizo la Reforma Agraria (1969), nacionalizó el petróleo y oficializó el quechua. Morales Bermúdez convocó a la Asamblea Constituyente, que dio la Constitución de 1979 y el voto a los analfabetos.',
    [['Reforma Agraria', 1969], ['Constitución de 1979', 1979]],
    [
      mc('¿Quién realizó la Reforma Agraria de 1969?', 'Juan Velasco Alvarado', 'Francisco Morales Bermúdez', 'Fernando Belaúnde', 'Manuel A. Odría'),
      vf('La Constitución de 1979 dio el voto a los analfabetos.', true)
    ]),
  T(69, 7, 'Segundo Gobierno de Belaúnde', '1980 – 1985',
    'Belaúnde devolvió los medios de comunicación y restableció las elecciones municipales. Enfrentó el Falso Paquisha (1981), el Fenómeno de El Niño (1983) y el inicio del terrorismo de Sendero Luminoso y el MRTA.',
    [['Inicio del conflicto armado interno', 1980], ['Fenómeno de El Niño', 1983]],
    [
      mc('¿Qué grupo terrorista inició el conflicto armado interno en 1980?', 'Sendero Luminoso', 'El MRTA', 'El APRA', 'El GEIN'),
      vf('El Fenómeno de El Niño de 1983 causó grandes daños durante el gobierno de Belaúnde.', true)
    ]),
  T(70, 7, 'Primer Gobierno de Alan García', '1985 – 1990',
    'García limitó el pago de la deuda al 10 % de las exportaciones y quiso estatizar la banca (1987). El gasto sin control causó una hiperinflación de más de 7000 % en 1990, y el terrorismo se extendió.',
    [['Intento de estatización de la banca', 1987]],
    [
      mc('¿Qué grave problema económico hubo en el primer gobierno de Alan García?', 'Hiperinflación', 'La crisis del guano', 'La Gran Depresión', 'La deuda del Contrato Grace'),
      vf('Alan García intentó estatizar la banca en 1987.', true)
    ]),
  T(71, 7, 'Gobierno de Alberto Fujimori', '1990 – 2000',
    'El «Fujishock» frenó la hiperinflación. El 5 de abril de 1992 dio un autogolpe y luego promulgó la Constitución de 1993. En 1992 se capturó a Abimael Guzmán. El régimen cayó en 2000 por los Vladivideos.',
    [['Autogolpe de Estado', 1992], ['Captura de Abimael Guzmán', 1992], ['Constitución de 1993', 1993], ['Paz con Ecuador (Acta de Brasilia)', 1998]],
    [
      mc('¿Qué ocurrió el 5 de abril de 1992?', 'El autogolpe de Fujimori', 'La captura de Abimael Guzmán', 'La firma de la paz con Ecuador', 'La difusión de los Vladivideos'),
      mc('¿Qué hizo caer al régimen de Fujimori en el año 2000?', 'Los Vladivideos', 'El Fenómeno de El Niño', 'La hiperinflación', 'El Baguazo')
    ]),
  T(72, 7, 'Gobierno de Valentín Paniagua', '2000 – 2001',
    'Tras la caída de Fujimori, Valentín Paniagua encabezó un gobierno de transición: restauró la democracia, inició juicios anticorrupción, creó la Comisión de la Verdad y garantizó elecciones limpias en 2001.',
    [['Gobierno de transición de Paniagua', 2000]],
    [
      mc('¿Qué creó el gobierno de transición de Valentín Paniagua?', 'La Comisión de la Verdad', 'El Ministerio de Inclusión Social', 'La Reforma Agraria', 'El TLC con Estados Unidos'),
      vf('Valentín Paniagua era presidente del Congreso cuando asumió el gobierno.', true)
    ]),
  T(73, 7, 'Gobierno de Alejandro Toledo', '2001 – 2006',
    'Toledo impulsó la descentralización (2002), la Carretera Interoceánica y negoció el TLC con EE. UU. En 2003 recibió el Informe de la CVR, que estimó unas 69 000 víctimas del conflicto armado interno.',
    [['Inicio de la descentralización', 2002], ['Informe Final de la CVR', 2003]],
    [
      mc('¿Cuántas víctimas estimó la Comisión de la Verdad y Reconciliación?', 'Cerca de 69 000', 'Cerca de 7000', 'Cerca de 200 000', 'Cerca de 1000'),
      vf('Alejandro Toledo impulsó la descentralización y regionalización.', true)
    ]),
  T(74, 7, 'Segundo Gobierno de Alan García', '2006 – 2011',
    'Con los altos precios de los minerales, el Perú creció mucho y redujo la pobreza; se firmaron TLC con EE. UU., China y la Unión Europea. Hubo el terremoto de Pisco (2007) y el Baguazo (2009).',
    [['Terremoto de Pisco', 2007], ['Conflicto de Bagua', 2009]],
    [
      mc('¿Qué desastre ocurrió el 15 de agosto de 2007?', 'El terremoto de Pisco e Ica', 'El Fenómeno de El Niño', 'El Baguazo', 'El huaico de Chosica'),
      vf('En el segundo gobierno de Alan García se firmaron varios Tratados de Libre Comercio.', true)
    ]),
  T(75, 7, 'Gobierno de Ollanta Humala', '2011 – 2016',
    'Humala creó el MIDIS y programas como Pensión 65, Beca 18 y Qali Warma. En 2014 el fallo de La Haya fijó la frontera marítima con Chile y dio al Perú cerca de 50 000 km² de mar.',
    [['Fallo de La Haya sobre el límite marítimo con Chile', 2014]],
    [
      mc('¿Qué programa social se creó en el gobierno de Humala?', 'Beca 18', 'Vaso de Leche', 'Seguro Social Obrero', 'Programa Huascarán'),
      mc('¿Qué definió el fallo de La Haya de 2014?', 'La frontera marítima entre Perú y Chile', 'La frontera con Ecuador', 'La devolución de Tacna', 'La frontera con Colombia')
    ]),
  T(76, 7, 'Crisis Política, Lava Jato y Pandemia', '2016 – 2021',
    'El caso Odebrecht destapó sobornos a políticos. PPK renunció (2018), Vizcarra disolvió el Congreso (2019) y enfrentó la COVID-19 hasta su vacancia, Merino gobernó 5 días y Sagasti dirigió el Bicentenario (2021).',
    [['Disolución del Congreso', 2019], ['Pandemia de COVID-19', 2020], ['Bicentenario de la Independencia', 2021]],
    [
      mc('¿Qué empresa brasileña está en el centro del caso Lava Jato?', 'Odebrecht', 'Petrobras', 'Embraer', 'Vale'),
      mc('¿Quién gobernó el Perú durante el Bicentenario de 2021?', 'Francisco Sagasti', 'Martín Vizcarra', 'Manuel Merino', 'Pedro Pablo Kuczynski')
    ]),
  T(77, 7, 'Inestabilidad y Transición Bicameral', '2021 – 2026',
    'Pedro Castillo, maestro rural, fue vacado y detenido el 7 de diciembre de 2022 tras anunciar un golpe de Estado fallido. Dina Boluarte fue la primera mujer presidenta del Perú; luego hubo presidencias interinas hasta 2026.',
    [['Fallido golpe de Pedro Castillo', 2022]],
    [
      mc('¿Quién fue la primera mujer en ejercer la presidencia del Perú?', 'Dina Boluarte', 'Mercedes Aráoz', 'Susana Villarán', 'Mercedes Cabanillas'),
      vf('Pedro Castillo fue vacado tras anunciar un golpe de Estado fallido en 2022.', true)
    ]),
  T(78, 7, 'Retorno a la Bicameralidad', '2026 – Actualidad',
    'Las elecciones generales de 2026 marcaron el retorno a un Congreso bicameral, con Cámara de Senadores y Cámara de Diputados, tras más de tres décadas de un Congreso unicameral (desde 1993). El nuevo gobierno asumió el 28 de julio de 2026.',
    [['Retorno a la bicameralidad', 2026]],
    [
      mc('¿Qué cámaras forman el Congreso bicameral?', 'Cámara de Senadores y Cámara de Diputados', 'Cámara Alta y Consejo de Ministros', 'Senado y Tribunal Constitucional', 'Cámara de Diputados y Defensoría'),
      vf('Desde la Constitución de 1993 el Perú tuvo un Congreso unicameral.', true)
    ])
];
