"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkForUpdates = checkForUpdates;
exports.applyZipUpdate = applyZipUpdate;
const RELEASES_API_URL = 'https://api.github.com/repos/qErGo1/poe2-act-companion/releases/latest';
const GENERIC_UPDATE_ERROR = 'Не удалось проверить обновления. Проверь интернет/VPN или попробуй позже.';
const INSTALLER_NOT_FOUND_ERROR = 'В релизе не найден установщик.';
function normalizeVersion(value) {
    return String(value ?? '')
        .trim()
        .replace(/^v/i, '');
}
function parseVersionParts(version) {
    const normalized = normalizeVersion(version);
    const coreVersion = normalized.split(/[+-]/, 1)[0] ?? '';
    return coreVersion.split('.').map((segment) => {
        const parsed = Number.parseInt(segment, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    });
}
function compareVersions(left, right) {
    const leftParts = parseVersionParts(left);
    const rightParts = parseVersionParts(right);
    const maxLength = Math.max(leftParts.length, rightParts.length, 3);
    for (let index = 0; index < maxLength; index += 1) {
        const leftPart = leftParts[index] ?? 0;
        const rightPart = rightParts[index] ?? 0;
        if (leftPart > rightPart) {
            return 1;
        }
        if (leftPart < rightPart) {
            return -1;
        }
    }
    return 0;
}
function isGitHubReleaseAsset(value) {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const asset = value;
    return (typeof asset.name === 'string' &&
        typeof asset.browser_download_url === 'string' &&
        (asset.size === undefined || typeof asset.size === 'number'));
}
function isGitHubReleaseResponse(value) {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const release = value;
    return (typeof release.tag_name === 'string' &&
        Array.isArray(release.assets) &&
        release.assets.every((asset) => isGitHubReleaseAsset(asset)));
}
function findInstallerAsset(assets) {
    const zip = assets.find((asset) => /overlay-ready\.zip$/i.test(asset.name))
        ?? assets.find((asset) => asset.name.toLowerCase().endsWith('.zip'));
    if (zip) {
        return zip;
    }
    const executableAssets = assets.filter((asset) => asset.name.toLowerCase().endsWith('.exe'));
    if (executableAssets.length === 0) {
        return null;
    }
    const preferredAsset = executableAssets.find((asset) => asset.name.toLowerCase().includes('setup'));
    return preferredAsset ?? executableAssets[0] ?? null;
}
function toErrorResult(currentVersion, message) {
    return {
        status: 'error',
        currentVersion,
        message
    };
}
function buildUpdateInfo(currentVersion, latestVersion, release, installerAsset) {
    const releaseName = typeof release.name === 'string' && release.name.trim()
        ? release.name.trim()
        : latestVersion;
    const releaseUrl = typeof release.html_url === 'string' && release.html_url.trim()
        ? release.html_url.trim()
        : `https://github.com/qErGo1/poe2-act-companion/releases/tag/${release.tag_name}`;
    return {
        currentVersion,
        latestVersion,
        releaseName,
        releaseUrl,
        downloadUrl: installerAsset.browser_download_url,
        body: typeof release.body === 'string' ? release.body.trim() : '',
        publishedAt: typeof release.published_at === 'string' ? release.published_at : undefined,
        assetName: installerAsset.name
    };
}
async function checkForUpdates(currentVersionInput) {
    const currentVersion = normalizeVersion(currentVersionInput);
    const requestUrl = `${RELEASES_API_URL}?t=${Date.now()}`;
    try {
        const response = await fetch(requestUrl, {
            headers: {
                Accept: 'application/vnd.github+json',
                'User-Agent': 'POE2 Act Companion Overlay'
            }
        });
        if (!response.ok) {
            return toErrorResult(currentVersion, GENERIC_UPDATE_ERROR);
        }
        const payload = (await response.json());
        if (!isGitHubReleaseResponse(payload)) {
            return toErrorResult(currentVersion, GENERIC_UPDATE_ERROR);
        }
        const latestVersion = normalizeVersion(payload.tag_name);
        const installerAsset = findInstallerAsset(payload.assets);
        if (!installerAsset) {
            return {
                status: 'error',
                currentVersion,
                latestVersion,
                message: INSTALLER_NOT_FOUND_ERROR
            };
        }
        if (compareVersions(latestVersion, currentVersion) > 0) {
            return {
                status: 'available',
                currentVersion,
                latestVersion,
                update: buildUpdateInfo(currentVersion, latestVersion, payload, installerAsset)
            };
        }
        return {
            status: 'none',
            currentVersion,
            latestVersion
        };
    }
    catch {
        return toErrorResult(currentVersion, GENERIC_UPDATE_ERROR);
    }
}

const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_child_process_1 = require("node:child_process");
const electron_1 = require("electron");
const UPDATE_ZIP_PREFIX = "https://github.com/qErGo1/poe2-act-companion/releases/download/";
async function applyZipUpdate(url) {
    if (typeof url !== "string" || !url.startsWith(UPDATE_ZIP_PREFIX) || !url.toLowerCase().endsWith(".zip")) {
        throw new Error("Update file is not from this project.");
    }
    const dest = node_path_1.join(electron_1.app.getPath("temp"), "poe2-overlay-update.zip");
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("Could not download the update.");
    }
    node_fs_1.writeFileSync(dest, Buffer.from(await response.arrayBuffer()));
    const installDir = node_path_1.dirname(process.execPath);
    const script = node_path_1.join(electron_1.app.getPath("temp"), "poe2-overlay-update.ps1");
    const q = (value) => "'" + String(value).replace(/'/g, "''") + "'";
    const ps = [
        "$ErrorActionPreference = 'Stop'",
        "Start-Sleep -Seconds 1",
        "while (Get-Process -Id " + process.pid + " -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }",
        "$out = Join-Path $env:TEMP 'poe2-overlay-update-unpack'",
        "if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force }",
        "Expand-Archive -LiteralPath " + q(dest) + " -DestinationPath $out -Force",
        "$inner = Join-Path $out 'POE2 Act Companion Overlay'",
        "if (-not (Test-Path -LiteralPath $inner)) { $inner = $out }",
        "Copy-Item -Path (Join-Path $inner '*') -Destination " + q(installDir) + " -Recurse -Force",
        "Start-Process -FilePath " + q(process.execPath)
    ].join("\r\n");
    node_fs_1.writeFileSync(script, ps, "utf8");
    const child = node_child_process_1.spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", script], {
        detached: true,
        stdio: "ignore",
        windowsHide: true
    });
    child.unref();
    setTimeout(() => electron_1.app.quit(), 500);
}

//# sourceMappingURL=update-service.js.map