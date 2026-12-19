// The starter templates are imported as their text (the build's and the tests' loader).
declare module '*.yaml' {
	const text: string;
	export default text;
}
