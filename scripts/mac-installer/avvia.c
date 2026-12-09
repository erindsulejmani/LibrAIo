// Avvio di LibrAIo.app: apre il server (Contents/MacOS/LibrAIo) in una finestra del Terminale,
// oppure, se LibrAIo è già acceso, apre solo il browser. Compilato da scripts/build-mac.mjs.
#include <arpa/inet.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static int giaAcceso(void) {
  int s = socket(AF_INET, SOCK_STREAM, 0);
  if (s < 0) return 0;
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(3000) };
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  int ok = connect(s, (struct sockaddr *)&a, sizeof a) == 0;
  close(s);
  return ok;
}

int main(void) {
  if (giaAcceso()) {
    execl("/usr/bin/open", "open", "http://localhost:3000", (char *)NULL);
    return 1;
  }
  char exe[PATH_MAX], vero[PATH_MAX], server[PATH_MAX];
  uint32_t n = sizeof exe;
  if (_NSGetExecutablePath(exe, &n) != 0 || !realpath(exe, vero)) return 1;
  char *barra = strrchr(vero, '/');
  if (!barra) return 1;
  *barra = '\0';
  snprintf(server, sizeof server, "%s/LibrAIo", vero);
  execl("/usr/bin/open", "open", "-a", "Terminal", server, (char *)NULL);
  return 1;
}
