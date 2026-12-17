FROM nginx:1.28-alpine

# Die statische Seite und ihre Weiterleitungen werden zusammen ausgeliefert.
COPY gateway/default.conf /etc/nginx/conf.d/default.conf
COPY web-ui/ /usr/share/nginx/html/
