import {
  Bed,
  Globe,
  Lamp,
  LampCeiling,
  LampDesk,
  LampFloor,
  LampWallDown,
  LampWallUp,
  Lightbulb,
  Sparkles,
  Spotlight,
  Star,
  TreePine,
  getIconComponent,
} from '../icons';

/**
 * Words in a lamp's name that say what kind of lamp it is, so each one gets
 * an icon that is easy to tell apart on the lights map. First match wins.
 */
const LAMP_KINDS = [
  { match: /stjärn|star/, icon: Star },
  { match: /jordglob|globe/, icon: Globe },
  { match: /julgran|gran\b|christmas tree|\btree/, icon: TreePine },
  { match: /slinga|string|strip|led-list|ljuslist/, icon: Sparkles },
  { match: /spot|flood|strålkastare/, icon: Spotlight },
  { match: /säng|natt|bed|night/, icon: Bed },
  { match: /skrivbord|desk|arbetslampa|läslampa|reading/, icon: LampDesk },
  { match: /golv|stålampa|floor|soff|sofa/, icon: LampFloor },
  { match: /dörr|door|ute|outdoor|entré/, icon: LampWallDown },
  { match: /vägg|wall/, icon: LampWallUp },
  { match: /tak|ceiling|pendel|pendant|plafond/, icon: LampCeiling },
  { match: /fönster|window|bord|table|svamp/, icon: Lamp },
];

const normalize = (text) => String(text || '').toLocaleLowerCase();

/**
 * The icon for a lamp: the one set in Home Assistant, otherwise one picked
 * from its name (then its entity id), otherwise a bulb.
 * @param {any} entity
 * @param {string} [name] the name as shown
 */
export function lampIcon(entity, name) {
  const iconName = entity?.attributes?.icon;
  const fromHa = iconName ? getIconComponent(iconName) : null;
  if (fromHa) return fromHa;
  const texts = [name, entity?.attributes?.friendly_name, entity?.entity_id?.split('.')[1]];
  for (const text of texts) {
    const value = normalize(text);
    if (!value) continue;
    const kind = LAMP_KINDS.find(({ match }) => match.test(value));
    if (kind) return kind.icon;
  }
  return Lightbulb;
}
