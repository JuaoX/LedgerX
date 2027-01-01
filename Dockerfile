FROM node:26-bookworm-slim AS web
WORKDIR /web
RUN npm install --global pnpm@12.31.0
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/index.html web/tsconfig.json ./
COPY web/src/ src/
COPY web/tests/ tests/
COPY web/public/ public/
RUN pnpm run test && pnpm run build

FROM maven:3.10.3-eclipse-temurin-25-noble AS java
WORKDIR /build
COPY backend/pom.xml ./
COPY backend/src/main/ src/main/
COPY --from=web /web/dist/ src/main/resources/static/
RUN mvn -B -ntp -DskipTests package

FROM eclipse-temurin:25-jre-noble
WORKDIR /opt/ledgerx
COPY --from=java /build/target/ledgerx.jar app.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java","-XX:MaxRAMPercentage=70","-jar","app.jar"]
