import { T, mc, vf, type HistTopic } from './types';

/** Bloques 1 y 2: Fundamentos, Prehistoria y Perú Antiguo (temas 1–25). */
export const TOPICS_A: HistTopic[] = [
  T(1, 1, 'Qué estudia la Historia', 'Base conceptual',
    'La Historia es la ciencia social que estudia los hechos humanos en el tiempo. Usa fuentes primarias (de la época) y secundarias (estudios posteriores), que pueden ser materiales, escritas, orales o audiovisuales.',
    [],
    [
      mc('Una crónica escrita durante la Conquista es una fuente…', 'Primaria y escrita', 'Secundaria y oral', 'Primaria y material', 'Secundaria y audiovisual'),
      vf('La Prehistoria es el periodo anterior a la escritura.', true)
    ]),
  T(2, 1, 'Teoría Creacionista y Evolucionista', 'Origen de la vida',
    'El creacionismo explica el origen del ser humano por la acción de una divinidad. El evolucionismo, formulado por Charles Darwin, plantea que las especies cambian lentamente por selección natural.',
    [['Darwin publica «El origen de las especies»', 1859]],
    [
      mc('¿Quién formuló la teoría de la evolución por selección natural?', 'Charles Darwin', 'Alex Hrdlička', 'Paul Rivet', 'Florentino Ameghino'),
      vf('La teoría creacionista se basa en textos sagrados y tradiciones religiosas.', true)
    ]),
  T(3, 1, 'Hominización', 'c. 4 millones – 40 000 a. C.',
    'Proceso de cambios biológicos (bipedismo, cerebro más grande) y culturales (herramientas, fuego, arte) que dio origen al ser humano. Especies clave: Australopithecus, Homo habilis, Homo erectus, neandertal y Homo sapiens.',
    [],
    [
      mc('¿Qué especie fabricó las primeras herramientas líticas?', 'Homo habilis', 'Australopithecus', 'Homo sapiens', 'Homo neanderthalensis'),
      vf('El Homo erectus dominó el fuego y salió de África.', true)
    ]),
  T(4, 1, 'Poblamiento de América: Teorías', 'c. 40 000 – 15 000 a. C.',
    'La teoría más aceptada es la Asiática de Alex Hrdlička: grupos de Siberia cruzaron a Alaska por el puente de Beringia. Otras: Oceánica (Paul Rivet), Australiana (Méndez Correa) y Autoctonista (Ameghino, hoy descartada).',
    [],
    [
      mc('Según la teoría Asiática, ¿por dónde llegaron los primeros pobladores a América?', 'El puente de Beringia', 'La Antártida', 'Las islas de Polinesia', 'El océano Atlántico'),
      mc('¿Qué teoría afirmaba que el ser humano se originó en las pampas argentinas?', 'Autoctonista (Ameghino)', 'Oceánica (Rivet)', 'Asiática (Hrdlička)', 'Australiana (Méndez Correa)')
    ]),
  T(5, 1, 'Poblamiento del Perú', 'c. 15 000 – 3500 a. C.',
    'En el Lítico vivieron cazadores nómadas (Pacaicasa, Paiján, Toquepala, Lauricocha). En el Arcaico aparecen la horticultura (Guitarrero), la domesticación de camélidos (Telarmachay) y aldeas como Chilca.',
    [],
    [
      mc('¿Dónde están las pinturas rupestres de escenas de caza (chaku)?', 'Toquepala (Tacna)', 'Guitarrero (Áncash)', 'Chilca (Lima)', 'Telarmachay (Junín)'),
      mc('¿Qué sitio muestra la domesticación más temprana de llamas y alpacas?', 'Telarmachay', 'Paiján', 'Pacaicasa', 'Lauricocha')
    ]),
  T(6, 2, 'Culturas Preincas: periodificación', '3500 a. C. – 1438 d. C.',
    'John Rowe ordenó el pasado andino en Horizontes (épocas de unidad panandina: Temprano, Medio y Tardío) e Intermedios (épocas de culturas regionales). Luis Lumbreras propuso una división socioeconómica.',
    [],
    [
      mc('En la periodificación de John Rowe, ¿qué es un Horizonte?', 'Una época de integración panandina bajo una cultura', 'Una época de culturas regionales independientes', 'El periodo anterior a la agricultura', 'La llegada de los españoles'),
      vf('Los Intermedios son periodos de florecimiento regional independiente.', true)
    ]),
  T(7, 2, 'Civilización Caral', 'c. 3500 – 1800 a. C.',
    'Caral, en el valle de Supe (Lima), es la civilización más antigua de América. No tenía cerámica, pero construyó pirámides, plazas circulares hundidas y unió la pesca de Áspero con la agricultura de algodón.',
    [['Inicio de la civilización Caral', -3500]],
    [
      mc('¿Por qué es famosa la civilización Caral?', 'Es la civilización más antigua de América', 'Creó las Líneas de Nazca', 'Fue el primer imperio andino', 'Inventó la cerámica polícroma'),
      vf('Caral ya usaba cerámica en sus templos.', false)
    ]),
  T(8, 2, 'Cultura Chavín', 'c. 1200 – 200 a. C.',
    'Primera gran cultura panandina (Horizonte Temprano), estudiada por Julio C. Tello. Su templo de Chavín de Huántar (Áncash) fue un oráculo con galerías subterráneas, el Lanzón Monolítico y las cabezas clavas.',
    [['Inicio de la cultura Chavín', -1200]],
    [
      mc('¿Qué arqueólogo estudió la cultura Chavín?', 'Julio C. Tello', 'María Reiche', 'Walter Alva', 'Max Uhle'),
      mc('¿Cuál de estas esculturas es de Chavín?', 'El Lanzón Monolítico', 'La Portada del Sol', 'El Tumi de oro', 'El Señor de Sipán')
    ]),
  T(9, 2, 'Cultura Paracas', 'c. 700 a. C. – 200 d. C.',
    'Se desarrolló en la península de Paracas (Ica). Es la cumbre de la textilería precolombina con sus mantos bordados, y practicó trepanaciones craneanas con instrumentos de obsidiana.',
    [['Inicio de la cultura Paracas', -700]],
    [
      mc('¿Por qué destaca la cultura Paracas?', 'Por sus mantos textiles y trepanaciones craneanas', 'Por sus puquios y geoglifos', 'Por su ciudad de barro más grande de América', 'Por sus huacos retratos'),
      vf('Julio C. Tello dividió Paracas en Cavernas y Necrópolis.', true)
    ]),
  T(10, 2, 'Cultura Nazca', 'c. 100 a. C. – 700 d. C.',
    'Cultura de la costa sur con centro en Cahuachi. Construyó acueductos subterráneos (puquios), hizo cerámica polícroma y trazó las Líneas de Nazca, estudiadas por María Reiche.',
    [['Inicio de la cultura Nazca', -100]],
    [
      mc('¿Cómo se llaman los acueductos subterráneos de los Nazca?', 'Puquios', 'Waru waru', 'Huachaques', 'Andenes'),
      mc('¿Quién estudió las Líneas de Nazca?', 'María Reiche', 'Ruth Shady', 'Julio C. Tello', 'Federico Kauffmann Doig')
    ]),
  T(11, 2, 'Cultura Moche', 'c. 100 – 800 d. C.',
    'Estado teocrático-militar de la costa norte. Construyó las Huacas del Sol y de la Luna, hizo huacos retratos y su orfebrería se ve en la tumba del Señor de Sipán, hallada en 1987 por Walter Alva.',
    [['Hallazgo de la tumba del Señor de Sipán', 1987]],
    [
      mc('¿Qué cultura hizo los famosos huacos retratos?', 'Moche', 'Nazca', 'Chavín', 'Chimú'),
      mc('¿Quién descubrió la tumba del Señor de Sipán?', 'Walter Alva', 'Max Uhle', 'Julio C. Tello', 'Ruth Shady')
    ]),
  T(12, 2, 'Cultura Tiahuanaco', 'c. 110 – 1200 d. C.',
    'Estado del altiplano del lago Titicaca (Horizonte Medio). Construyó la Portada del Sol y Puma Punku, cultivó en camellones (waru waru) y controló varios pisos ecológicos.',
    [],
    [
      mc('¿Dónde se desarrolló Tiahuanaco?', 'En el altiplano del lago Titicaca', 'En la costa norte', 'En el valle de Supe', 'En la selva amazónica'),
      vf('La Portada del Sol pertenece a la cultura Tiahuanaco.', true)
    ]),
  T(13, 2, 'Imperio Wari', 'c. 600 – 1200 d. C.',
    'Nació en Ayacucho y es considerado el primer imperio expansivo panandino. Fundó ciudades administrativas como Pikillacta y Wiracochapampa, y abrió caminos que luego usaron los incas.',
    [['Inicio del Imperio Wari', 600]],
    [
      mc('¿Cuál fue el primer imperio expansivo panandino?', 'Wari', 'Chimú', 'Chavín', 'Lambayeque'),
      mc('¿Cuál de estas ciudades administrativas fue Wari?', 'Pikillacta', 'Chan Chan', 'Caral', 'Kuélap')
    ]),
  T(14, 2, 'Cultura Lambayeque', 'c. 750 – 1375 d. C.',
    'Cultura de la costa norte ligada a la leyenda de Ñaimlap. Alcanzó el máximo desarrollo de la orfebrería, con máscaras y el cuchillo ceremonial Tumi. Fue conquistada por los chimúes en 1375.',
    [['Los chimúes conquistan Lambayeque', 1375]],
    [
      mc('¿Qué objeto ceremonial es símbolo de la cultura Lambayeque?', 'El Tumi', 'El Lanzón', 'El kero', 'El aríbalo'),
      vf('La cultura Lambayeque está asociada a la leyenda de Ñaimlap.', true)
    ]),
  T(15, 2, 'Cultura Chachapoyas', 'c. 800 – 1470 d. C.',
    'Los «guerreros de las nubes» de Amazonas construyeron la fortaleza de Kuélap y el Gran Pajatén, y enterraban a sus muertos en acantilados: sarcófagos de Carajía y mausoleos de Revash.',
    [],
    [
      mc('¿Qué fortaleza construyeron los Chachapoyas?', 'Kuélap', 'Sacsayhuamán', 'Pikillacta', 'Chan Chan'),
      vf('Los sarcófagos de Carajía son de la cultura Chachapoyas.', true)
    ]),
  T(16, 2, 'Reino Chimú', 'c. 1000 – 1470 d. C.',
    'Reino de la costa norte con capital en Chan Chan, la ciudad de barro más grande de América. Cultivó en huachaques, pescó en caballitos de totora y fue conquistado por Túpac Yupanqui hacia 1470.',
    [['Túpac Yupanqui conquista el Reino Chimú', 1470]],
    [
      mc('¿Cuál fue la capital del Reino Chimú?', 'Chan Chan', 'Batán Grande', 'Cahuachi', 'Cusco'),
      mc('¿Qué Inca conquistó el Reino Chimú?', 'Túpac Yupanqui', 'Manco Cápac', 'Atahualpa', 'Huáscar')
    ]),
  T(17, 2, 'Cultura Chincha', 'c. 1100 – 1480 d. C.',
    'Gran potencia comercial de la costa sur. Navegaba en balsas hasta Ecuador para cambiar cobre y pescado por mullu (concha Spondylus). Dio nombre al Chinchaysuyo y se unió pacíficamente al Tahuantinsuyo.',
    [],
    [
      mc('¿Por qué destacaron los Chincha?', 'Por su comercio marítimo y terrestre', 'Por sus geoglifos en el desierto', 'Por ser el primer imperio andino', 'Por sus fortalezas en las nubes'),
      vf('El Chinchaysuyo tomó su nombre de la cultura Chincha.', true)
    ]),
  T(18, 2, 'Evolución de la Cultura Inca', 'c. 1200 – 1532 d. C.',
    'Los incas explicaban su origen con las leyendas de Manco Cápac y Mama Ocllo y de los Hermanos Ayar. Pachacútec venció a los chancas en 1438 y empezó el imperio; Túpac Yupanqui logró la mayor expansión.',
    [['Pachacútec vence a los chancas', 1438]],
    [
      mc('¿Qué victoria inició el Imperio del Tahuantinsuyo en 1438?', 'La de Pachacútec sobre los chancas', 'La de Atahualpa sobre Huáscar', 'La de Túpac Yupanqui sobre los chimúes', 'La de Manco Cápac en el Cusco'),
      vf('La leyenda de los Hermanos Ayar explica el origen de los incas.', true)
    ]),
  T(19, 2, 'Organización Política del Tahuantinsuyo', '1438 – 1532',
    'El Sapa Inca, hijo del Sol, gobernaba con su sucesor, el Auqui. Lo apoyaban el Consejo Imperial, el Tocricoc (gobernador provincial), el Tucuy Ricuy (inspector) y el Curaca (jefe del ayllu).',
    [],
    [
      mc('¿Cómo se llamaba el inspector imperial, «el que todo lo ve»?', 'Tucuy Ricuy', 'Curaca', 'Auqui', 'Amauta'),
      mc('¿Quién era el jefe del ayllu?', 'El Curaca', 'El Sapa Inca', 'El Tocricoc', 'El chasqui')
    ]),
  T(20, 2, 'Organización Administrativa del Tahuantinsuyo', '1438 – 1532',
    'El imperio se dividía en cuatro suyos unidos en el Cusco. Se controlaba con el Qhapaq Ñan (red de caminos), los chasquis (mensajeros) y los quipus (cuerdas con nudos para contar).',
    [],
    [
      mc('¿Qué suyo estaba al norte del Cusco?', 'Chinchaysuyo', 'Collasuyo', 'Antisuyo', 'Contisuyo'),
      mc('¿Para qué servían los quipus?', 'Para llevar cuentas y registros', 'Para cultivar en terrazas', 'Para navegar en el mar', 'Para curar enfermedades')
    ]),
  T(21, 2, 'Organización Social del Tahuantinsuyo', '1438 – 1532',
    'La sociedad tenía realeza (Sapa Inca, Coya), nobleza de sangre y de privilegio, y pueblo: hatunrunas (campesinos), mitimaes (colonos trasladados), yanaconas (servidores) y piñas (prisioneros de guerra).',
    [],
    [
      mc('¿Quiénes eran los mitimaes?', 'Colonos trasladados por el Estado', 'Prisioneros de guerra', 'Maestros de la nobleza', 'Mensajeros del Inca'),
      vf('Los hatunrunas eran la base campesina del pueblo inca.', true)
    ]),
  T(22, 2, 'Organización Económica del Tahuantinsuyo', '1438 – 1532',
    'La economía se basaba en la reciprocidad (ayuda mutua) y la redistribución (el Estado guardaba en qullqas). El trabajo se hacía en ayni (familiar), minka (comunal) y mita (por turnos para el Estado).',
    [],
    [
      mc('¿Qué era la mita?', 'Trabajo obligatorio por turnos para el Estado', 'Ayuda mutua entre familias', 'Trabajo comunal para el ayllu', 'Un impuesto en oro'),
      mc('¿Cómo se llamaban los almacenes del Estado inca?', 'Qullqas', 'Tambos', 'Huacas', 'Acllahuasis')
    ]),
  T(23, 2, 'La Educación en el Tahuantinsuyo', '1438 – 1532',
    'La educación formal era solo para la nobleza: los varones iban al Yachayhuasi con los amautas, y las mujeres escogidas al Acllahuasi. El pueblo aprendía en la familia y el ayllu.',
    [],
    [
      mc('¿Cómo se llamaban los maestros del Yachayhuasi?', 'Amautas', 'Curacas', 'Quipucamayocs', 'Mamaconas'),
      vf('En el Tahuantinsuyo todos los niños iban al Yachayhuasi.', false)
    ]),
  T(24, 2, 'Cultura y Arte en el Tahuantinsuyo', '1438 – 1532',
    'La arquitectura inca era sólida, sencilla y simétrica, con muros sin argamasa y puertas trapezoidales: Machu Picchu, Sacsayhuamán, Ollantaytambo. En cerámica destacan el aríbalo y el kero.',
    [],
    [
      mc('¿Qué era el aríbalo?', 'Un cántaro de base cónica para la chicha', 'Un vaso ceremonial de madera', 'Un tejido fino de vicuña', 'Un cuchillo ceremonial'),
      vf('Las puertas de la arquitectura inca son trapezoidales.', true)
    ]),
  T(25, 2, 'Cosmovisión en el Tahuantinsuyo', '1438 – 1532',
    'El cosmos andino tenía tres mundos: Hanan Pacha (arriba), Kay Pacha (la tierra) y Uku Pacha (abajo). Sus dioses eran Inti (Sol), Wiracocha (creador), Pachamama (Tierra) y Quilla (Luna).',
    [],
    [
      mc('¿Qué era el Uku Pacha?', 'El mundo subterráneo de los muertos y las semillas', 'El mundo de los dioses y los astros', 'El mundo de los seres vivos', 'La fiesta principal del Sol'),
      mc('¿Quién era el dios oficial del Tahuantinsuyo?', 'Inti', 'Illapa', 'Pachacámac', 'Quilla')
    ])
];
