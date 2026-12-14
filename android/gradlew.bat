@echo off
setlocal
if defined GRADLE_HOME if exist "%GRADLE_HOME%\bin\gradle.bat" goto from_home
where gradle.bat >nul 2>nul
if not errorlevel 1 goto from_path
for /d %%D in ("%USERPROFILE%\.gradle\wrapper\dists\gradle-9.3.1-bin\*") do (
    if exist "%%D\gradle-9.3.1\bin\gradle.bat" (
        set "GRADLE_HOME=%%D\gradle-9.3.1"
        goto from_home
    )
)
echo Set GRADLE_HOME to Gradle 9.3.1 and JAVA_HOME to JDK 21.
exit /b 1

:from_home
call "%GRADLE_HOME%\bin\gradle.bat" %*
exit /b %ERRORLEVEL%

:from_path
call gradle.bat %*
exit /b %ERRORLEVEL%
