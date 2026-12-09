#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Maven can inherit JAVA_HOME from the original Java 19 toolchain even when PATH
# resolves the installed Java 21. Keep the compiler and the runtime on one JDK.
export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")"
export MAVEN_OPTS="${MAVEN_OPTS:--Xmx768m}"
exec mvn -q spring-boot:run \
  -Dspring-boot.run.profiles=local,workspace \
  -Dspring-boot.run.arguments="--dealstudio.business-date=2027-01-11 --dealstudio.jobs.enabled=false"
