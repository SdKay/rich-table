// The script build is meant to work from a plain <script> tag, so it brings its own YAML reader. A host that bundles
// the package uses the module build and installs one itself (`setYamlAdapter`, from @sdkxyx/rich-table-core).
import { parse, stringify } from 'yaml';
import { setYamlAdapter } from '@sdkxyx/rich-table-core/internal';

// The core schema: a date such as 2026-07-17 stays text instead of becoming a timestamp.
setYamlAdapter({
	parse: (source): unknown => parse(source, { schema: 'core' }),
	stringify: (value) => stringify(value, { lineWidth: 0 }),
});
