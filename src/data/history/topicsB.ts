import { T, mc, vf, type HistTopic } from './types';

/** Bloques 3, 4 y 5: Conquista, Virreinato e Independencia (temas 26–50). */
export const TOPICS_B: HistTopic[] = [
  T(26, 3, 'Inventos del siglo XV', '1401 – 1500',
    'La brújula, el astrolabio y la carabela hicieron posibles los grandes viajes. La imprenta de tipos móviles de Gutenberg difundió el conocimiento y la pólvora cambió la guerra.',
    [['Gutenberg crea la imprenta de tipos móviles', 1440]],
    [
      mc('¿Quién inventó la imprenta de tipos móviles?', 'Johannes Gutenberg', 'Cristóbal Colón', 'Vasco da Gama', 'Enrique el Navegante'),
      mc('¿Para qué servía el astrolabio?', 'Para calcular la latitud en el mar', 'Para imprimir libros', 'Para disparar cañones', 'Para medir la hora en tierra')
    ]),
  T(27, 3, 'Descubrimientos Geográficos', 'c. 1415 – 1498',
    'La caída de Constantinopla (1453) cerró las rutas a Asia y Portugal y España buscaron caminos por mar. Bartolomé Díaz pasó el cabo de Buena Esperanza (1488) y Vasco da Gama llegó a la India (1498).',
    [['Los turcos toman Constantinopla', 1453], ['Bartolomé Díaz pasa el cabo de Buena Esperanza', 1488], ['Vasco da Gama llega a la India', 1498]],
    [
      mc('¿Qué hecho bloqueó las rutas terrestres hacia Asia?', 'La toma de Constantinopla por los turcos', 'El Tratado de Tordesillas', 'La llegada de Colón a América', 'La invención de la imprenta'),
      vf('Vasco da Gama llegó a la India navegando alrededor de África.', true)
    ]),
  T(28, 3, 'Llegada Europea a América', '1492',
    'Con apoyo de los Reyes Católicos, Cristóbal Colón zarpó con La Niña, La Pinta y la Santa María y llegó a Guanahaní el 12 de octubre de 1492. En 1494 el Tratado de Tordesillas repartió tierras entre España y Portugal.',
    [['Colón llega a América', 1492], ['Tratado de Tordesillas', 1494]],
    [
      mc('¿A qué isla llegó Colón el 12 de octubre de 1492?', 'Guanahaní', 'Cuba', 'La Española', 'Puerto Rico'),
      mc('¿Qué tratado repartió las tierras nuevas entre España y Portugal?', 'Tratado de Tordesillas', 'Tratado de Ancón', 'Tratado de Versalles', 'Capitulación de Toledo')
    ]),
  T(29, 3, 'Viajes de Pizarro', '1524 – 1532',
    'Pizarro, Almagro y Luque formaron en Panamá la Empresa del Levante. En el segundo viaje ocurrió el episodio de los Trece de la Isla del Gallo; en el tercero fundaron San Miguel de Piura, primera ciudad española del Perú.',
    [['Primer viaje de Pizarro', 1524], ['Capitulación de Toledo', 1529], ['Fundación de San Miguel de Piura', 1532]],
    [
      mc('¿Quién financió la Empresa del Levante?', 'Hernando de Luque', 'Diego de Almagro', 'Francisco Pizarro', 'Vicente de Valverde'),
      mc('¿Cuál fue la primera ciudad española fundada en el Perú?', 'San Miguel de Piura', 'Lima', 'Jauja', 'Cusco')
    ]),
  T(30, 3, 'Invasión y Conquista del Tahuantinsuyo', '1532 – 1535',
    'El 16 de noviembre de 1532 Pizarro capturó a Atahualpa en Cajamarca. Pese al rescate en oro y plata, fue ejecutado en 1533. Pizarro tomó el Cusco y fundó Lima el 18 de enero de 1535.',
    [['Captura de Atahualpa en Cajamarca', 1532], ['Ejecución de Atahualpa', 1533], ['Fundación de Lima', 1535]],
    [
      mc('¿Dónde fue capturado Atahualpa?', 'En Cajamarca', 'En el Cusco', 'En Tumbes', 'En Jauja'),
      mc('¿En qué fecha se fundó Lima?', '18 de enero de 1535', '28 de julio de 1821', '16 de noviembre de 1532', '12 de octubre de 1492')
    ]),
  T(31, 3, 'Caída del Imperio Incaico y Vilcabamba', '1532 – 1572',
    'El imperio cayó por la guerra civil entre Huáscar y Atahualpa, el apoyo de etnias rivales a los españoles y las epidemias. Manco Inca resistió desde Vilcabamba; Túpac Amaru I fue ejecutado en 1572.',
    [['Rebelión de Manco Inca', 1536], ['Ejecución de Túpac Amaru I', 1572]],
    [
      vf('Las epidemias europeas como la viruela ayudaron a la caída del imperio inca.', true),
      mc('¿Quién fue el último Inca de Vilcabamba, ejecutado en 1572?', 'Túpac Amaru I', 'Manco Inca', 'Sayri Túpac', 'Atahualpa')
    ]),
  T(32, 3, 'Guerras Civiles entre Conquistadores', '1537 – 1554',
    'Pizarristas y almagristas lucharon por el Cusco: Almagro fue ejecutado (1538) y Pizarro asesinado (1541). Luego Gonzalo Pizarro se rebeló contra las Leyes Nuevas y fue vencido por Pedro de la Gasca (1548).',
    [['Batalla de Las Salinas', 1538], ['Asesinato de Francisco Pizarro', 1541], ['Batalla de Jaquijahuana', 1548]],
    [
      mc('¿Contra qué leyes se rebeló Gonzalo Pizarro?', 'Las Leyes Nuevas de 1542', 'La Constitución de Cádiz', 'Las Leyes de Indias de Toledo', 'El Decreto de Libre Comercio'),
      vf('Francisco Pizarro murió asesinado en 1541.', true)
    ]),
  T(33, 4, 'El Perú y su Virreinato', '1542 – 1824',
    'El Virreinato del Perú se creó con las Leyes Nuevas de 1542. El virrey Francisco de Toledo lo organizó: hizo la Visita General, creó las reducciones de indios y reglamentó la mita minera de Potosí.',
    [['Creación del Virreinato del Perú', 1542], ['Gobierno del virrey Toledo', 1569]],
    [
      mc('¿Qué virrey organizó las reducciones de indios y la mita minera?', 'Francisco de Toledo', 'Fernando de Abascal', 'José de La Serna', 'Joaquín de la Pezuela'),
      vf('El Virreinato del Perú se creó mediante las Leyes Nuevas de 1542.', true)
    ]),
  T(34, 4, 'Organización Política del Virreinato', 'Siglos XVI – XVIII',
    'En España mandaban el Rey y el Consejo de Indias. En el Perú gobernaban el Virrey, la Real Audiencia (justicia), los Corregimientos (provincias, luego reemplazados por Intendencias) y los Cabildos (municipios).',
    [],
    [
      mc('¿Qué institución era el máximo tribunal de justicia en el Perú virreinal?', 'La Real Audiencia', 'El Cabildo', 'El Corregimiento', 'La Casa de Contratación'),
      mc('¿Qué reemplazó a los Corregimientos en el siglo XVIII?', 'Las Intendencias', 'Los Cabildos', 'Las Reducciones', 'Los Virreinatos')
    ]),
  T(35, 4, 'Organización Económica del Virreinato', 'Siglos XVI – XVIII',
    'La economía siguió el mercantilismo y el monopolio comercial: solo España comerciaba con sus colonias. Impuestos clave: el quinto real (20 % de la minería), el tributo indígena, la alcabala y el diezmo.',
    [],
    [
      mc('¿Qué era el quinto real?', 'El 20 % de la producción minera para el rey', 'Un impuesto a la compraventa', 'El tributo para la Iglesia', 'Un impuesto de aduanas'),
      vf('Durante el Virreinato el Perú podía comerciar libremente con Inglaterra.', false)
    ]),
  T(36, 4, 'Actividades Económicas del Virreinato', 'Siglos XVI – XVIII',
    'La minería era el eje: plata de Potosí y mercurio (azogue) de Huancavelica. Había haciendas en costa y sierra y obrajes, talleres textiles con duras condiciones de trabajo.',
    [],
    [
      mc('¿De dónde salía el mercurio (azogue) del Virreinato?', 'Huancavelica', 'Potosí', 'Cerro de Pasco', 'Arequipa'),
      mc('¿Qué eran los obrajes?', 'Talleres textiles', 'Minas de plata', 'Haciendas de azúcar', 'Puertos comerciales')
    ]),
  T(37, 4, 'Organización Social del Virreinato', 'Siglos XVI – XVIII',
    'La sociedad se dividía en República de Españoles (peninsulares y criollos) y República de Indios (curacas e indios del común). El mestizaje creó castas, y en la base estaba la población esclavizada de origen africano.',
    [],
    [
      mc('¿Cómo se llamaba a los españoles nacidos en América?', 'Criollos', 'Peninsulares', 'Mestizos', 'Chapetones'),
      vf('Los indios del común estaban obligados a pagar tributo y cumplir la mita.', true)
    ]),
  T(38, 4, 'Manifestaciones Culturales del Virreinato', 'Siglos XVI – XVIII',
    'En 1551 se fundó la Universidad de San Marcos, la más antigua de América. El arte mezcló lo andino y lo europeo: barroco andino, Escuela Cusqueña de pintura y escritores como el Inca Garcilaso y Guamán Poma.',
    [['Fundación de la Universidad de San Marcos', 1551]],
    [
      mc('¿Cuál es la universidad más antigua de América, fundada en 1551?', 'San Marcos', 'San Antonio Abad', 'La Católica', 'San Cristóbal de Huamanga'),
      mc('¿Qué escuela de pintura nació en el Virreinato?', 'La Escuela Cusqueña', 'La Escuela de Sagres', 'La Escuela de Chavín', 'La Escuela Limeña de Grabado')
    ]),
  T(39, 4, 'Acontecimientos Mundiales del Siglo XVIII', '1701 – 1800',
    'La Ilustración defendió la razón, la separación de poderes (Montesquieu) y la soberanía popular (Rousseau). Hubo despotismo ilustrado en Europa y en Gran Bretaña nació la Revolución Industrial.',
    [],
    [
      mc('¿Qué pensador propuso la separación de poderes?', 'Montesquieu', 'Rousseau', 'Voltaire', 'Darwin'),
      vf('La Primera Revolución Industrial nació en Gran Bretaña.', true)
    ]),
  T(40, 4, 'Antecedentes de las Reformas Borbónicas', '1700 – 1759',
    'Al morir Carlos II sin hijos (1700) estalló la Guerra de Sucesión y los Borbones llegaron al trono español. El imperio sufría contrabando, corrupción y poca recaudación.',
    [['Muere Carlos II y llegan los Borbones', 1700]],
    [
      mc('¿Qué dinastía reemplazó a los Habsburgo en España?', 'Los Borbones', 'Los Tudor', 'Los Austrias', 'Los Bonaparte'),
      vf('Las Reformas Borbónicas buscaban mejorar la recaudación del imperio.', true)
    ]),
  T(41, 4, 'Reformas Borbónicas y Rebeliones Indígenas', '1759 – 1788',
    'Carlos III creó el Virreinato del Río de la Plata (1776), las Intendencias y el libre comercio, y expulsó a los jesuitas (1767). Hubo rebeliones como la de Juan Santos Atahualpa y la de Túpac Amaru II (1780).',
    [['Expulsión de los jesuitas', 1767], ['Creación del Virreinato del Río de la Plata', 1776], ['Rebelión de Túpac Amaru II', 1780]],
    [
      mc('¿Cuál era el nombre de Túpac Amaru II?', 'José Gabriel Condorcanqui', 'Juan Santos Atahualpa', 'Mateo Pumacahua', 'Francisco de Zela'),
      mc('¿Qué virreinato, creado en 1776, le quitó Potosí al Perú?', 'Río de la Plata', 'Nueva Granada', 'Nueva España', 'Chile')
    ]),
  T(42, 4, 'Independencia de las Trece Colonias', '1776',
    'Por los impuestos sin representación, las Trece Colonias declararon su independencia el 4 de julio de 1776 y vencieron a Gran Bretaña con George Washington. Inspiraron a los criollos de Hispanoamérica.',
    [['Independencia de Estados Unidos', 1776]],
    [
      mc('¿Quién redactó la Declaración de Independencia de Estados Unidos?', 'Thomas Jefferson', 'George Washington', 'Benjamin Franklin', 'Simón Bolívar'),
      vf('La independencia de Estados Unidos demostró que era posible separarse de una metrópoli europea.', true)
    ]),
  T(43, 4, 'La Revolución Francesa', '1789 – 1799',
    'Empezó con la Toma de la Bastilla (14 de julio de 1789) y la Declaración de los Derechos del Hombre. Difundió los ideales de libertad, igualdad y fraternidad que inspiraron la independencia americana.',
    [['Toma de la Bastilla', 1789]],
    [
      mc('¿Qué hecho inició la Revolución Francesa en 1789?', 'La Toma de la Bastilla', 'El Motín del Té', 'La coronación de Napoleón', 'La caída de Constantinopla'),
      mc('¿Cuál era el lema de la Revolución Francesa?', 'Libertad, igualdad y fraternidad', 'Orden y progreso', 'Unión y libertad', 'Firme y feliz por la unión')
    ]),
  T(44, 5, 'Invasión Napoleónica a España', '1808 – 1814',
    'Napoleón invadió España, depuso a Fernando VII y puso a su hermano José en el trono. En América se formaron Juntas de Gobierno, y las Cortes de Cádiz dieron la Constitución liberal de 1812.',
    [['Napoleón invade España', 1808], ['Constitución de Cádiz', 1812]],
    [
      mc('¿A qué rey depuso Napoleón en España?', 'Fernando VII', 'Carlos III', 'Felipe V', 'Carlos II'),
      vf('La Constitución de Cádiz de 1812 abolió la mita.', true)
    ]),
  T(45, 5, 'Precursores de la Independencia', 'c. 1780 – 1820',
    'Los reformistas (Baquíjano y Carrillo, Rodríguez de Mendoza, Hipólito Unanue) pedían cambios dentro del imperio. Los separatistas (Viscardo y Guzmán, Riva Agüero, Miranda) querían romper con España.',
    [['Carta a los españoles americanos de Viscardo', 1791]],
    [
      mc('¿Quién escribió la «Carta a los españoles americanos»?', 'Juan Pablo Viscardo y Guzmán', 'Hipólito Unanue', 'José Baquíjano y Carrillo', 'Mariano Melgar'),
      mc('Hipólito Unanue fue editor de…', 'El Mercurio Peruano', 'La Gaceta de Lima', 'El Comercio', 'El Peruano')
    ]),
  T(46, 5, 'Rebeliones contra el Virrey Abascal', '1808 – 1815',
    'El virrey Abascal hizo del Perú el centro realista de Sudamérica. Aun así hubo rebeliones: Zela en Tacna (1811), Crespo y Castillo en Huánuco (1812) y la de los hermanos Angulo y Pumacahua en el Cusco (1814).',
    [['Rebelión de Zela en Tacna', 1811], ['Rebelión de Huánuco', 1812], ['Rebelión del Cusco (Pumacahua)', 1814]],
    [
      mc('¿Qué poeta participó en la rebelión del Cusco de 1814?', 'Mariano Melgar', 'Ricardo Palma', 'José Santos Chocano', 'César Vallejo'),
      vf('Francisco Antonio de Zela se rebeló en Tacna en 1811.', true)
    ]),
  T(47, 5, 'Corriente Libertadora del Sur', '1820 – 1822',
    'José de San Martín, tras liberar Argentina y Chile, desembarcó en Paracas en 1820. Entró a Lima y proclamó la Independencia del Perú el 28 de julio de 1821 en la Plaza Mayor.',
    [['San Martín desembarca en Paracas', 1820], ['Proclamación de la Independencia', 1821]],
    [
      mc('¿Dónde desembarcó San Martín en 1820?', 'En Paracas', 'En el Callao', 'En Tumbes', 'En Arica'),
      mc('¿Quién proclamó la Independencia del Perú el 28 de julio de 1821?', 'José de San Martín', 'Simón Bolívar', 'Antonio José de Sucre', 'José de la Riva Agüero')
    ]),
  T(48, 5, 'Protectorado y Entrevista de Guayaquil', '1821 – 1822',
    'Como Protector, San Martín creó la Biblioteca Nacional, la bandera y el Himno, y la Ley de Vientres. En julio de 1822 se reunió con Bolívar en Guayaquil; después convocó al Primer Congreso y dejó el Perú.',
    [['Entrevista de Guayaquil', 1822]],
    [
      mc('¿Con quién se reunió San Martín en Guayaquil?', 'Simón Bolívar', 'Antonio José de Sucre', 'Bernardo O\'Higgins', 'José de La Serna'),
      mc('¿Qué establecía la Ley de Vientres?', 'La libertad de los hijos de esclavos nacidos desde 1821', 'El fin del tributo indígena', 'El voto de las mujeres', 'La creación de la bandera')
    ]),
  T(49, 5, 'Corriente Libertadora del Norte', '1823 – 1824',
    'El Congreso llamó a Simón Bolívar en 1823. Las victorias de Junín (6 de agosto de 1824) y Ayacucho (9 de diciembre de 1824, al mando de Sucre) sellaron la independencia del Perú y Sudamérica.',
    [['Llegada de Bolívar al Perú', 1823], ['Batalla de Ayacucho', 1824]],
    [
      mc('¿Quién dirigió la batalla de Ayacucho?', 'Antonio José de Sucre', 'Simón Bolívar', 'José de San Martín', 'Andrés de Santa Cruz'),
      mc('¿Qué batalla de 1824 se ganó con caballería, con los Húsares del Perú?', 'Junín', 'Ayacucho', 'Pichincha', 'Maipú')
    ]),
  T(50, 5, 'Dictadura de Bolívar', '1824 – 1826',
    'Bolívar promovió la creación de Bolivia (1825), el Congreso de Panamá y la Constitución Vitalicia para formar la Federación de los Andes. Ante la oposición peruana, dejó el Perú en 1826.',
    [['Creación de Bolivia', 1825], ['Bolívar deja el Perú', 1826]],
    [
      mc('¿Qué país se creó en 1825 a partir del Alto Perú?', 'Bolivia', 'Ecuador', 'Colombia', 'Chile'),
      vf('La Constitución Vitalicia fue muy popular y rigió por décadas.', false)
    ])
];
