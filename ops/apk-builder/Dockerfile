# Medeo Android APK жинауға арналған дайын контейнер бейнесі.
# Ішінде: Ubuntu 24.04, JDK 17, Node 22.14, Android SDK (API 36/37, Build-Tools 36/37, NDK 27.1, CMake 3.22),
# Ninja, ccache, Gradle 9.4.1 zip және Google Maven Central айнасы бар.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    ANDROID_HOME=/opt/android-sdk \
    ANDROID_SDK_ROOT=/opt/android-sdk \
    PATH=/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-sdk/platform-tools:/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin

RUN apt-get update && apt-get install -y --no-install-recommends \
      openjdk-17-jdk-headless \
      curl ca-certificates git unzip zip xz-utils zstd ccache python3 jq ninja-build \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-x64.tar.xz \
      | tar -xJ -C /usr/local --strip-components=1 \
    && node -v && npm -v

RUN mkdir -p /opt/android-sdk/cmdline-tools \
    && curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip -o /tmp/clt.zip \
    && unzip -q /tmp/clt.zip -d /tmp/clt \
    && mv /tmp/clt/cmdline-tools /opt/android-sdk/cmdline-tools/latest \
    && rm -rf /tmp/clt /tmp/clt.zip \
    && yes | sdkmanager --sdk_root=/opt/android-sdk --licenses >/dev/null \
    && sdkmanager --sdk_root=/opt/android-sdk \
         "platform-tools" \
         "platforms;android-36" \
         "platforms;android-37.0" \
         "build-tools;36.0.0" \
         "build-tools;37.0.0" \
         "ndk;27.1.12297006" \
         "cmake;3.22.1" \
    && rm -rf /opt/android-sdk/.temp /root/.android

RUN mkdir -p /opt/medeo \
    && curl -fsSL https://services.gradle.org/distributions/gradle-9.4.1-bin.zip -o /opt/gradle-9.4.1-bin.zip \
    && echo "2ab2958f2a1e51120c326cad6f385153bb11ee93b3c216c5fccebfdfbb7ec6cb  /opt/gradle-9.4.1-bin.zip" | sha256sum -c -

COPY maven-mirror.init.gradle /opt/medeo/maven-mirror.init.gradle
