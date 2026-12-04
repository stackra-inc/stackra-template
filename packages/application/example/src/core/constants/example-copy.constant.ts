/**
 * Stackra file contract:
 * Purpose: `EXAMPLE_COPY`, the English text of the example's console page and mobile screen.
 * Boundary: data only.
 * Runtime: isomorphic
 * Governing contract: ADR 0007 (documentation).
 */

/**
 * The package's own name, on a line of its own so `stackra create`'s rename changes no line the formatter wraps.
 */
const PACKAGE_NAME = "@figentra/acme-example";

// shortcut: English literals until the package ships its `lang/` catalogues and the screens translate.
/** The example's text. */
export const EXAMPLE_COPY = Object.freeze({
  title: "Acme example",
  console: `This page is the ${PACKAGE_NAME} package, loaded into the OS console shell through its import map.`,
  mobile: `This screen is the ${PACKAGE_NAME} package, registered into the OS mobile template.`,
});
