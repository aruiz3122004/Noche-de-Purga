import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  Gamepad2,
  Map as MapIcon,
  Shield,
  Skull,
  Swords,
  X,
} from 'lucide-react';

interface WikiModalProps {
  onClose: () => void;
}

type WikiTab = 'survival' | 'maps' | 'arsenal' | 'enemies' | 'cctv' | 'controls';

const WIKI_TABS: { id: WikiTab; label: string; icon: React.ReactNode }[] = [
  { id: 'survival', label: 'Supervivencia', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'maps', label: 'Mapas', icon: <MapIcon className="w-3.5 h-3.5" /> },
  { id: 'arsenal', label: 'Armas e Ítems', icon: <Swords className="w-3.5 h-3.5" /> },
  { id: 'enemies', label: 'Enemigos', icon: <Skull className="w-3.5 h-3.5" /> },
  { id: 'cctv', label: 'Cámaras', icon: <Camera className="w-3.5 h-3.5" /> },
  { id: 'controls', label: 'Controles', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
];

export const WikiModal: React.FC<WikiModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<WikiTab>('survival');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      data-testid="wiki-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040508]/94 px-3 sm:px-5 py-3 sm:py-5 select-none pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col border-t border-b border-white/18 bg-[#07090e]/97 px-4 sm:px-8 py-3.5 sm:py-5 shadow-[0_24px_80px_rgba(0,0,0,0.95)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-2.5 sm:pb-3.5 border-b border-white/12">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#dc2626]" />
            <h2 className="font-display text-lg sm:text-2xl font-bold tracking-[0.2em] uppercase text-white hud-title-shadow">
              INSTRUCTIVO · WIKI DE PURGA
            </h2>
          </div>
          <button
            type="button"
            data-testid="close-wiki-btn"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 font-hud text-xs uppercase tracking-[0.18em] text-white/65 hover:text-white cursor-pointer py-1 outline-none"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-3 sm:gap-5 overflow-x-auto pt-2.5 pb-2 border-b border-white/10 shrink-0 [scrollbar-width:none]">
          {WIKI_TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-wiki-tab={t.id}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setTab(t.id);
                }}
                className={`inline-flex items-center gap-1.5 shrink-0 pb-1.5 border-b-2 font-display text-[11px] sm:text-xs font-bold uppercase tracking-[0.11em] transition-colors cursor-pointer outline-none ${
                  active
                    ? 'border-[#dc2626] text-white'
                    : 'border-transparent text-white/45 hover:text-white/85'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto py-3.5 sm:py-4 pr-1 space-y-4 font-hud text-sm leading-relaxed text-white/85 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.22)_transparent]">
          {tab === 'survival' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="space-y-2 border-b md:border-b-0 border-white/10 pb-3 md:pb-0">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Sigilo, Escondites y Ruido
                </h3>
                <p>
                  Correr, disparar o golpear muebles genera ondas de sonido que atraen a los asesinos. Apaga la linterna cuando necesites pasar desapercibido.
                </p>
                <p>
                  <strong className="text-white">Escondites seguros:</strong> Mientras permanezcas oculto debajo de una cama, dentro de un armario o casillero, <strong className="text-white">ningún enemigo ni jefe puede hacerte daño</strong>.
                </p>
                <p>
                  <strong className="text-white">Barricadas:</strong> Recoge tablas para reforzar puertas y frenar a los perseguidores.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-[#dc2626]/70 pb-1">
                  Mateo y Compañeros · ¿Aliado o Traidor?
                </h3>
                <p>
                  Puedes iniciar con hasta <strong className="text-white">2 acompañantes (Mateo y Sofía)</strong>. En cada partida se decide en secreto si cada uno es un sobreviviente real o un traidor infiltrado.
                </p>
                <p className="text-white">
                  <strong>Señal clave para descubrir la traición:</strong>
                </p>
                <ul className="space-y-1.5 text-white/85 pl-3 border-l-2 border-[#dc2626]">
                  <li>
                    <strong className="text-white">Si los enemigos persiguen y hieren a Mateo:</strong> es un sobreviviente real y <strong className="text-white">nunca te traicionará</strong>. Protégelo porque puede morir.
                  </li>
                  <li>
                    <strong className="text-white">Si los enemigos ignoran a Mateo y no lo atacan:</strong> está aliado con ellos y <strong className="text-white">te traicionará en cualquier momento</strong>. ¡Mantente alerta!
                  </li>
                </ul>
              </section>

              <section className="md:col-span-2 space-y-1.5 pt-2 border-t border-white/10">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">
                  Eventos Impredecibles y Modificadores
                </h3>
                <p>
                  Cada partida arranca con un <strong className="text-white">modificador único</strong> (Niebla Tóxica, Tormenta Eléctrica, Cacería Letal, etc.) y dispara eventos inesperados durante la noche: suministros aéreos, frenesí de sangre, interferencia de radar o sirenas señuelo.
                </p>
              </section>
            </div>
          )}

          {tab === 'maps' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <section className="space-y-2 border-b md:border-b-0 border-white/10 pb-3">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-[#dc2626] pb-1">
                  1. Vecindario
                </h3>
                <p>
                  Barrio residencial con casas de 2 pisos, comisaría, hospital, escuela e iglesia. Los asesinos pueden cortar los interruptores de luz por sector.
                </p>
                <p className="text-white">
                  <strong>Escape:</strong> Reúne las 5 piezas mecánicas (motor, batería, aceite, bujías, gasolina) e instálalas en el Auto de Escape.
                </p>
              </section>

              <section className="space-y-2 border-b md:border-b-0 border-white/10 pb-3">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-emerald-500 pb-1">
                  2. La Selva
                </h3>
                <p>
                  Cabañas de madera, templos y un río al este. La señal de cámaras es débil y hay sectarios con hechizos y bestias salvajes.
                </p>
                <p className="text-white">
                  <strong>Escape:</strong> Reúne las 5 piezas del bote y llévalas al muelle del río para huir navegando.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-amber-500 pb-1">
                  3. La Factoría
                </h3>
                <p>
                  Complejo industrial iluminado por una Planta Eléctrica central. Usa <strong className="text-white">ductos de ventilación</strong> (donde nadie de afuera puede golpearte ni tú a ellos) y busca llaves en los vestidores para conducir autos del estacionamiento.
                </p>
                <p className="text-white">
                  <strong>Escape:</strong> Saquea 4 depósitos de recursos y desactiva la Puerta de Entrada (CAM-01).
                </p>
              </section>

              <section className="md:col-span-3 pt-2 border-t border-white/10">
                <p className="text-white/90">
                  <strong className="text-amber-300 uppercase tracking-wider">★ Final Secreto (Easter Egg):</strong>{' '}
                  Si completas los <strong className="text-white">5 acertijos secundarios</strong> repartidos en cualquier mapa, revelarás una ruta de escape oculta exclusiva marcada con una estrella dorada en el mapa.
                </p>
              </section>
            </div>
          )}

          {tab === 'arsenal' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Armas (8 Ranuras)
                </h3>
                <ul className="space-y-1.5">
                  <li><strong className="text-white">1 · Bate:</strong> Cuerpo a cuerpo con gran aturdimiento (durabilidad limitada).</li>
                  <li><strong className="text-white">2 · Hacha:</strong> Daño pesado letal a corta distancia (durabilidad limitada).</li>
                  <li><strong className="text-white">3 · Pistola 9mm:</strong> Equilibrada y recargable.</li>
                  <li><strong className="text-white">4 · Escopeta:</strong> Cono de perdigones devastador de cerca.</li>
                  <li><strong className="text-white">5 · Machete:</strong> Corte veloz con gran durabilidad.</li>
                  <li><strong className="text-white">6 · Rifle Táctico:</strong> Alta cadencia y precisión a larga distancia.</li>
                  <li><strong className="text-white">7 · Ballesta:</strong> Disparo silencioso de alto daño sin alertar enemigos.</li>
                  <li className="text-amber-200">
                    <strong className="text-white">8 · Destello:</strong> Lanza un destello cegador hacia el cielo que dura <strong className="text-white">10 segundos</strong> y quita la visión a <strong className="text-white">todos los enemigos y superjefes</strong> (Gigante, Chamán y El Loco).
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Equipamiento e Ítems
                </h3>
                <ul className="space-y-1.5">
                  <li><strong className="text-white">Bengala:</strong> Ilumina todo el mapa durante 24 segundos y revela amenazas en el radar.</li>
                  <li><strong className="text-white">Botiquín:</strong> Restaura salud y cura el estado Debilitado.</li>
                  <li><strong className="text-white">Baterías:</strong> Recargan tu linterna desde la rueda de inventario.</li>
                  <li><strong className="text-white">Tablet CCTV:</strong> Solo puedes llevar una por partida. Permite ver las 12 cámaras desde cualquier lugar.</li>
                  <li>
                    <strong className="text-white">Carga de Tablet y Subidas de Voltaje:</strong> Conéctala en un tomacorriente de cualquier habitación con luz. Si sabotean la electricidad <strong className="text-white">5 veces mientras carga</strong>, se averiará permanentemente.
                  </li>
                </ul>
              </section>
            </div>
          )}

          {tab === 'enemies' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Enemigos Comunes
                </h3>
                <ul className="space-y-1.5">
                  <li><strong className="text-white">Asesinos del Vecindario:</strong> Patrullan, flanquean en grupo, rompen barricadas y sabotean interruptores eléctricos.</li>
                  <li><strong className="text-white">Sectarios y Bestias (Selva):</strong> Lanzan hechizos de fuego, sombra o maldición y persiguen a gran velocidad entre cabañas.</li>
                  <li><strong className="text-white">Obreros (Factoría):</strong> Recolectan tus pistas de rastro; al llegar al 100% triangulan tu posición. Si entran tras de ti a un ducto, te perseguirán dentro.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-[#dc2626] pb-1">
                  Superjefes (Inmortales · Cada ~150s)
                </h3>
                <ul className="space-y-2">
                  <li>
                    <strong className="text-white">El Gigante (Vecindario):</strong> Hace temblar el piso, rompe paredes dejando huecos transitables y no puede subir al 2º piso. 1 golpe te debilita, el 2º te mata.
                  </li>
                  <li>
                    <strong className="text-white">El Chamán (La Selva):</strong> Atraviesa paredes y sube al 2º piso. Lanza maldiciones que drenan vigor y salud.
                  </li>
                  <li>
                    <strong className="text-white">El Loco de la Camioneta (Factoría):</strong> Arrasa las calles a gran velocidad, destroza autos estacionados y embiste muros.
                  </li>
                </ul>
                <p className="text-amber-200 text-xs uppercase tracking-wider pt-1">
                  Consejo: Escóndete al ver la alerta o lanza un Destello al cielo para cegarlos 10 segundos.
                </p>
              </section>
            </div>
          )}

          {tab === 'cctv' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Sistema de 12 Cámaras Móviles
                </h3>
                <p>
                  Usa los terminales fijos de seguridad o tu <strong className="text-white">Tablet CCTV</strong> para vigilar los 4 sectores del mapa.
                </p>
                <p>
                  Todas las cámaras se pueden <strong className="text-white">mover/panear</strong> con las teclas de movimiento, las flechas, los botones táctiles o el stick izquierdo del mando.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Los 5 Acertijos Secundarios
                </h3>
                <p>
                  En cada mapa hay 5 paneles interactivos: <strong className="text-white">Circuitos, PIN de 3 dígitos</strong> (busca la nota con el código), <strong className="text-white">Cables de color, Secuencia y Frecuencia</strong>.
                </p>
                <p>
                  Cada fallo genera ruido. Al completar los 5, desbloqueas el <strong className="text-amber-300">escape secreto</strong> de ese mapa.
                </p>
              </section>
            </div>
          )}

          {tab === 'controls' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Teclado y Mouse
                </h3>
                <p><strong className="text-white">W A S D:</strong> Mover / Mover cámara</p>
                <p><strong className="text-white">Shift:</strong> Correr</p>
                <p><strong className="text-white">Espacio:</strong> Interactuar / Esconderse / Barricar</p>
                <p><strong className="text-white">Clic Izq:</strong> Atacar / Lanzar Destello</p>
                <p><strong className="text-white">Rueda / 1–8:</strong> Cambiar arma</p>
                <p><strong className="text-white">R / F / I / Q / M:</strong> Recargar, Linterna, Inventario, Cámaras, Mapa</p>
                <p className="text-xs text-white/55 pt-1">Todo es remapeable en Configuración.</p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Control / Mando
                </h3>
                <p><strong className="text-white">Stick Izq:</strong> Mover / Mover cámara</p>
                <p><strong className="text-white">Stick Der:</strong> Apuntar 360°</p>
                <p><strong className="text-white">RT / X (Cuadrado):</strong> Atacar</p>
                <p><strong className="text-white">A (Cruz):</strong> Acción / Interactuar</p>
                <p><strong className="text-white">LT / L3:</strong> Correr</p>
                <p><strong className="text-white">B (Círculo) / Y (Triángulo):</strong> Linterna / Recargar</p>
                <p><strong className="text-white">LB / RB:</strong> Cambiar arma o cámara</p>
                <p><strong className="text-white">R3 / D-Up / D-Down / Back / Start:</strong> Cámaras, Inventario, Mapa, Pausa</p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white border-b border-white/15 pb-1">
                  Móvil (Modo Horizontal)
                </h3>
                <p>
                  Gira tu teléfono en horizontal para tener visión completa del mapa.
                </p>
                <p>
                  Usa el <strong className="text-white">joystick táctil izquierdo</strong> para moverte y los <strong className="text-white">botones circulares derechos</strong> para atacar, interactuar, correr, cambiar arma, recargar, abrir el inventario y vigilar las cámaras.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end pt-2.5 sm:pt-3 border-t border-white/12">
          <button
            type="button"
            onClick={onClose}
            className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-white border-b-2 border-[#dc2626] hover:border-white pb-1 cursor-pointer transition-colors outline-none"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
