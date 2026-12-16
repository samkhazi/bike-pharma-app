#!/bin/bash
# Rehearsal of shop live on two local MySQL 8 servers (1 = online on 3401, 2 = shop on 3402; the tunnel ports are direct
# here): the same SQL as online.sh / online-kit.sh / bs-shop.sh. Checks: the copy, logins, both ways after an outage,
# stock +/- from both sides, odd/even ids, only the two databases. Needs mysqld (apt install mysql-server-8.0); run as root.
set -e
q(){ mysql -uroot -N -B -S /tmp/mm/d$1/s.sock -e "$2"; }
for n in 1 2; do d=/tmp/mm/d$n; rm -rf $d; mkdir -p $d; chown mysql:mysql $d; mysqld --initialize-insecure --user=mysql --datadir=$d >/dev/null 2>&1
  mysqld --user=mysql --datadir=$d --port=$((3400+n)) --socket=$d/s.sock --mysqlx=OFF --pid-file=$d/p.pid --log-error=$d/err.log --server-id=$n --log-bin=mysql-bin --skip-replica-start --daemonize >/dev/null; done
sleep 3
# ONLINE today (server 1): ROW format default, ids normal; data + a stranger db that must not go to the shop
q 1 "CREATE DATABASE bsdb; CREATE DATABASE mldb; CREATE DATABASE other;
 CREATE TABLE bsdb.cms_products(id INT AUTO_INCREMENT PRIMARY KEY, name TEXT, stock TEXT);
 CREATE TABLE bsdb.invoice(id INT AUTO_INCREMENT PRIMARY KEY, invoice_no VARCHAR(30), created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE bsdb.a_service_bookings(id INT AUTO_INCREMENT PRIMARY KEY, phone TEXT);
 CREATE TABLE mldb.items(id INT AUTO_INCREMENT PRIMARY KEY, qty INT); CREATE TABLE other.t(id INT);
 INSERT INTO bsdb.cms_products(name,stock) VALUES('plug','10'),('oil','20'); INSERT INTO bsdb.invoice(invoice_no) VALUES('BS2627/100'),('BS2627/101');
 INSERT INTO mldb.items(qty) VALUES(5); CREATE USER 'bs_jobcard'@'127.0.0.1' IDENTIFIED BY 'jc'; GRANT SELECT, INSERT, UPDATE ON bsdb.* TO 'bs_jobcard'@'127.0.0.1';"
# online.sh pair: MIXED + repl login
q 1 "SET PERSIST binlog_format='MIXED'; CREATE USER 'bs_shoprepl'@'127.0.0.1' IDENTIFIED WITH caching_sha2_password BY 'onl'; GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO 'bs_shoprepl'@'127.0.0.1';"
# shop mysql_config
q 2 "SET PERSIST binlog_format='MIXED'; SET PERSIST auto_increment_increment=2; SET PERSIST auto_increment_offset=1;"
# online.sh live: ids even online
q 1 "SET PERSIST auto_increment_increment=2; SET PERSIST auto_increment_offset=2;"
# online-kit.sh: dump
mysqldump -uroot -S /tmp/mm/d1/s.sock --single-transaction --quick --source-data=2 --set-gtid-purged=OFF --routines --triggers --events --databases bsdb mldb > /tmp/mm/data.sql
for UH in $(mysql -uroot -S /tmp/mm/d1/s.sock -N -B -e "SELECT DISTINCT CONCAT(QUOTE(User),'@',QUOTE(Host)) FROM mysql.db WHERE Db IN ('bsdb','mldb')"); do
  case "$UH" in *"'root'"*|*"'bs_shoprepl'"*) continue;; esac
  echo "$(mysql -uroot -S /tmp/mm/d1/s.sock -N -B -e "SET SESSION print_identified_with_as_hex = ON; SHOW CREATE USER $UH" | sed 's/^CREATE USER /CREATE USER IF NOT EXISTS /');"; mysql -uroot -S /tmp/mm/d1/s.sock -N -B -e "SHOW GRANTS FOR $UH" | sed 's/$/;/'; done > /tmp/mm/users.sql
# writes online while the shop imports (customer app booking + a stock change) - must arrive at the shop
q 1 "INSERT INTO bsdb.a_service_bookings(phone) VALUES('98'); UPDATE bsdb.cms_products SET stock = stock + 3 WHERE id = 1;"
# bs-shop import_db
{ echo "SET sql_log_bin = 0;"; echo "DROP DATABASE IF EXISTS \`bsdb\`; DROP DATABASE IF EXISTS \`mldb\`;"; cat /tmp/mm/data.sql; } | mysql -uroot -S /tmp/mm/d2/s.sock
{ echo "SET sql_log_bin = 0;"; cat /tmp/mm/users.sql; echo "FLUSH PRIVILEGES;"; } | mysql -uroot -S /tmp/mm/d2/s.sock -f
q 2 "SET sql_log_bin = 0; CREATE USER IF NOT EXISTS 'bs_shoprepl'@'127.0.0.1' IDENTIFIED WITH caching_sha2_password BY 'shp'; GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO 'bs_shoprepl'@'127.0.0.1';"
S=$(q 2 "SHOW BINARY LOG STATUS" 2>/dev/null || q 2 "SHOW MASTER STATUS"); FILE=$(echo "$S" | awk '{print $1}'); POS=$(echo "$S" | awk '{print $2}')
L=$(grep -m1 -E "CHANGE (MASTER|REPLICATION SOURCE) TO" /tmp/mm/data.sql); F=$(echo "$L" | grep -oE "_LOG_FILE='[^']+'" | cut -d"'" -f2); P=$(echo "$L" | grep -oE "_LOG_POS=[0-9]+" | cut -d= -f2)
echo "kit place $F $P ; shop place $FILE $POS"
q 2 "CHANGE REPLICATION SOURCE TO SOURCE_HOST='127.0.0.1', SOURCE_PORT=3401, SOURCE_USER='bs_shoprepl', SOURCE_PASSWORD='onl', SOURCE_LOG_FILE='$F', SOURCE_LOG_POS=$P, SOURCE_CONNECT_RETRY=10, GET_SOURCE_PUBLIC_KEY=1;
  CHANGE REPLICATION FILTER REPLICATE_WILD_DO_TABLE = ('bsdb.%', 'mldb.%'); START REPLICA;"
q 1 "STOP REPLICA; CHANGE REPLICATION SOURCE TO SOURCE_HOST='127.0.0.1', SOURCE_PORT=3402, SOURCE_USER='bs_shoprepl', SOURCE_PASSWORD='shp', SOURCE_LOG_FILE='$FILE', SOURCE_LOG_POS=$POS, SOURCE_CONNECT_RETRY=10, GET_SOURCE_PUBLIC_KEY=1;
  CHANGE REPLICATION FILTER REPLICATE_WILD_DO_TABLE = ('bsdb.%', 'mldb.%'); START REPLICA;"
sleep 2
# a normal day: shop bills + stock, online booking; then internet off, both sides write; back
q 2 "INSERT INTO bsdb.invoice(invoice_no) VALUES('BS2627/102'); UPDATE bsdb.cms_products SET stock = stock - 1 WHERE id = 1; UPDATE mldb.items SET qty = qty - 1;"
q 1 "INSERT INTO bsdb.a_service_bookings(phone) VALUES('97'); INSERT INTO other.t VALUES(1);"
sleep 1; q 1 "STOP REPLICA"; q 2 "STOP REPLICA"
q 2 "INSERT INTO bsdb.invoice(invoice_no) VALUES('BS2627/103'); UPDATE bsdb.cms_products SET stock = stock - 2 WHERE id = 1;"
q 1 "INSERT INTO bsdb.a_service_bookings(phone) VALUES('96'); UPDATE bsdb.cms_products SET stock = stock + 10 WHERE id = 3;"
q 1 "START REPLICA"; q 2 "START REPLICA"; sleep 2
for n in 1 2; do echo "== $n"; q $n "SELECT CONCAT(id,':',name,'=',stock) FROM bsdb.cms_products; SELECT CONCAT(id,':',invoice_no) FROM bsdb.invoice; SELECT GROUP_CONCAT(CONCAT(id,':',phone)) FROM bsdb.a_service_bookings; SELECT qty FROM mldb.items; SELECT COUNT(*) FROM mysql.user WHERE user='bs_jobcard'" | tr '\n' ' '; echo
  mysql -uroot -S /tmp/mm/d$n/s.sock -e "SHOW REPLICA STATUS\G" | grep -E "Replica_(IO|SQL)_Running:|Last_(IO|SQL)_Error:" | tr -s ' ' | tr '\n' ' '; echo; done
q 2 "SHOW DATABASES" | tr '\n' ' '
