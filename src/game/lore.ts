import { MapId } from './types';

export interface MapIntroSlide {
  kicker: string;
  headline: string;
  body: string;
  accentColor: string;
  sceneTheme: 'city' | 'jungle' | 'factory';
}

export interface MapIntroStory {
  mapId: MapId;
  mapTitle: string;
  subtitle: string;
  objectiveSummary: string;
  slides: MapIntroSlide[];
}

export const MAP_INTRO_STORIES: Record<MapId, MapIntroStory> = {
  vecindario: {
    mapId: 'vecindario',
    mapTitle: 'EL VECINDARIO',
    subtitle: 'SECTOR RESIDENCIAL EN CUARENTENA',
    objectiveSummary: 'Reúne las 5 piezas del auto de escape y huye del barrio.',
    slides: [
      {
        kicker: '19:00 · EL APAGÓN',
        headline: 'ATRAPADO TRAS LAS SIRENAS',
        body: 'Las alarmas de la Purga bloquearon las avenidas antes de que pudieras salir de la ciudad. Tu vehículo se detuvo en medio del vecindario y las calles quedaron selladas.',
        accentColor: '#dc2626',
        sceneTheme: 'city',
      },
      {
        kicker: 'AMENAZA EN LAS SOMBRAS',
        headline: 'NO ESTÁS SOLO EN ESTE BARRIO',
        body: 'Asesinos enmascarados patrullan las casas, sabotean los interruptores eléctricos y cazan por sonido. Cada cierto tiempo emerge El Gigante: si el suelo tiembla, escóndete o cégalo con un Destello.',
        accentColor: '#f59e0b',
        sceneTheme: 'city',
      },
      {
        kicker: 'TU OBJETIVO',
        headline: 'REPARA EL AUTO DE ESCAPE',
        body: 'Explora hospitales, comisaría y viviendas para reunir las 5 piezas mecánicas (motor, batería, aceite, bujías y combustible). Instálalas en el vehículo averiado y escapa antes del amanecer.',
        accentColor: '#ef4444',
        sceneTheme: 'city',
      },
    ],
  },
  selva: {
    mapId: 'selva',
    mapTitle: 'LA SELVA',
    subtitle: 'RESERVA PROHIBIDA DEL RÍO NEGRO',
    objectiveSummary: 'Encuentra las 5 piezas del bote en las cabañas y navega río abajo.',
    slides: [
      {
        kicker: 'ACCIDENTE EN LA NIEBLA',
        headline: 'CAÍDA EN TERRITORIO OLVIDADO',
        body: 'La avioneta de evacuación perdió potencia durante la tormenta y se estrelló entre los árboles. Despertaste rodeado de cabañas de madera, ruinas antiguas y una señal de radio casi muerta.',
        accentColor: '#10b981',
        sceneTheme: 'jungle',
      },
      {
        kicker: 'LA SECTA Y EL CHAMÁN',
        headline: 'RITUALES BAJO EL FOLLAJE',
        body: 'Sectarios armados con hechizos y bestias salvajes defienden el bosque. Cuando el aire se enfríe, El Chamán aparecerá atravesando paredes y pisos para maldecir a quien encuentre.',
        accentColor: '#a855f7',
        sceneTheme: 'jungle',
      },
      {
        kicker: 'TU OBJETIVO',
        headline: 'CONSTRUYE EL BOTE DEL RÍO',
        body: 'Busca las 5 piezas náuticas repartidas entre los templos y cabañas de madera, llévalas al muelle del río al este y escapa por el agua. Si completas los 5 acertijos ocultos, descubrirás una salida secreta.',
        accentColor: '#38bdf8',
        sceneTheme: 'jungle',
      },
    ],
  },
  factoria: {
    mapId: 'factoria',
    mapTitle: 'LA FACTORÍA',
    subtitle: 'COMPLEJO INDUSTRIAL ACTIVO',
    objectiveSummary: 'Roba los recursos de los depósitos, controla la planta y abre la Puerta de Entrada.',
    slides: [
      {
        kicker: 'INFILTRACIÓN NOCTURNA',
        headline: 'INTRUSO EN LA PLANTA',
        body: 'Entraste al complejo industrial por los túneles de servicio para robar recursos vitales antes del cierre total. Las puertas blindadas se sellaron detrás de ti y la planta sigue operando.',
        accentColor: '#f97316',
        sceneTheme: 'factory',
      },
      {
        kicker: 'TURNO HOSTIL',
        headline: 'TRABAJADORES, DUCTOS Y LA CAMIONETA',
        body: 'Los obreros saben que hay un intruso y rastrean tus pistas. Usa los ductos de ventilación, vigila la entrada desde el cuarto de cámaras y mantente fuera de las calles cuando ruga El Loco de la Camioneta.',
        accentColor: '#dc2626',
        sceneTheme: 'factory',
      },
      {
        kicker: 'TU OBJETIVO',
        headline: 'ROBA EL BOTÍN Y DESACTIVA LA PUERTA',
        body: 'Saquea los depósitos de recursos, consigue llaves en los vestidores para usar los autos del estacionamiento y anula el cierre de la Puerta de Entrada (CAM-01) para escapar con vida.',
        accentColor: '#eab308',
        sceneTheme: 'factory',
      },
    ],
  },
};

export function getMapIntroStory(mapId: MapId): MapIntroStory {
  return MAP_INTRO_STORIES[mapId] ?? MAP_INTRO_STORIES.vecindario;
}
