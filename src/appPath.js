/* The page's own path, for building game and invite addresses. An address
   typed as host// has the path "//", and a link starting "//" means another
   host, so the browser refuses it: collapse leading slashes to one. */
export const appPath = (pathname = location.pathname) => pathname.replace(/^\/{2,}/, "/");
