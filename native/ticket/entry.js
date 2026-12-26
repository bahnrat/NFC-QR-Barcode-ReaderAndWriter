import { SchemaBuilder, BitBuffer } from 'asn1-per-ts';
import { RAIL_TICKET_SCHEMAS } from './node_modules/dosipas-ts/dist/schemas.js';
export { decodeTicketFromBytes as header } from './node_modules/dosipas-ts/dist/decoder.js';
const cache = {};
export function fcb(version, bytes) { const c = cache[version] || (cache[version] = SchemaBuilder.buildAll(RAIL_TICKET_SCHEMAS[version])); return c.UicRailTicketData.decode(BitBuffer.from(bytes)); }
