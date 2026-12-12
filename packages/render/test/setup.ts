import { parse, stringify } from 'yaml';
// Installed through the entry the tests read the format by, so the slot is the one the code under test reads.
import { setYamlAdapter } from '@sdkxyx/rich-table-core/internal';

setYamlAdapter({
	parse: (source): unknown => parse(source, { schema: 'core' }),
	stringify: (value) => stringify(value, { lineWidth: 0 }),
});
