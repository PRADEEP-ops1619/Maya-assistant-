const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");
module.exports = function withMayaLogo(config) {
  return withDangerousMod(config, ["android", async (cfg) => {
    const mascot = fs.readFileSync(path.join(cfg.modRequest.projectRoot, "mascot.ts"), "utf8");
    const img = Buffer.from(mascot.match(/base64,([A-Za-z0-9+/=]+)/)[1], "base64");
    const res = path.join(cfg.modRequest.platformProjectRoot, "app/src/main/res");
    for (const dir of fs.readdirSync(res)) {
      if (dir.startsWith("drawable")) {
        for (const name of ["splashscreen_image.png", "splashscreen_logo.png"]) {
          const f = path.join(res, dir, name);
          if (fs.existsSync(f)) fs.writeFileSync(f, img);
        }
        continue;
      }
      if (!dir.startsWith("mipmap")) continue;
      for (const name of ["ic_launcher.png","ic_launcher_round.png","ic_launcher_foreground.png"]) {
        const f = path.join(res, dir, name);
        if (fs.existsSync(f)) fs.writeFileSync(f, img);
      }
    }
    return cfg;
  }]);
};
