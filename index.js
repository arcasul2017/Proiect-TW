const express = require("express");
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");
const sass = require("sass");

app = express();

app.set("view engine", "ejs");
// folderul views se cauta implicit in process.cwd(); il legam de __dirname,
// ca serverul sa mearga si cand e pornit din alt folder (ex: node vin_ro/index.js)
app.set("views", path.join(__dirname, "views"));

// __dirname = folderul in care e index.js; process.cwd() = folderul din care am pornit node
// (sunt la fel doar daca pornim serverul din folderul proiectului)
console.log("Folder index.js (__dirname):", __dirname);
console.log("Cale fisier (__filename):", __filename);
console.log("Folder curent de lucru (process.cwd()):", process.cwd());

obGlobal = {
    obErori: null,
    obImagini: null,
    folderScss: path.join(__dirname, "resurse/scss"),
    folderCss: path.join(__dirname, "resurse/css"),
    folderBackup: path.join(__dirname, "backup")
};

// folderele in care aplicatia genereaza fisiere
vect_foldere = ["temp", "logs", "backup", "fisiere_uploadate"];
for (let folder of vect_foldere) {
    let caleFolder = path.join(__dirname, folder);
    if (!fs.existsSync(caleFolder)) {
        fs.mkdirSync(caleFolder);
    }
}


/* ------------------------- erori ------------------------- */

function initErori() {
    let continut = fs.readFileSync(path.join(__dirname, "resurse/json/erori.json")).toString("utf-8");
    obGlobal.obErori = JSON.parse(continut);
    // calea imaginii devine absoluta (pornind de la cale_baza);
    // path.posix.join pune "/" intre foldere si pe Windows (e o cale din URL, nu de pe disc)
    let errDefault = obGlobal.obErori.eroare_default;
    errDefault.imagine = path.posix.join(obGlobal.obErori.cale_baza, errDefault.imagine);
    for (let eroare of obGlobal.obErori.info_erori) {
        eroare.imagine = path.posix.join(obGlobal.obErori.cale_baza, eroare.imagine);
    }
}

// BONUS: verificarea fisierului erori.json la pornirea serverului
function verificaErori() {
    let caleJson = path.join(__dirname, "resurse/json/erori.json");
    if (!fs.existsSync(caleJson)) {
        console.error("EROARE: nu exista fisierul " + caleJson + ". Aplicatia se inchide.");
        process.exit();
    }
    let continut = fs.readFileSync(caleJson).toString("utf-8");
    let ob = JSON.parse(continut);

    // proprietatile principale
    for (let prop of ["info_erori", "cale_baza", "eroare_default"]) {
        if (ob[prop] === undefined) {
            console.error("EROARE erori.json: lipseste proprietatea \"" + prop + "\" din obiectul principal.");
        }
    }

    // eroarea default
    if (ob.eroare_default) {
        for (let prop of ["titlu", "text", "imagine"]) {
            if (ob.eroare_default[prop] === undefined) {
                console.error("EROARE erori.json: eroarea default nu are proprietatea \"" + prop + "\".");
            }
        }
    }

    // folderul cu imagini (cale_baza e de forma /resurse/..., deci o lipim de __dirname)
    let caleBazaAbs = path.join(__dirname, ob.cale_baza || "");
    if (ob.cale_baza && !fs.existsSync(caleBazaAbs)) {
        console.error("EROARE erori.json: folderul din cale_baza (" + caleBazaAbs + ") nu exista.");
    }
    else if (ob.cale_baza) {
        // fiecare imagine trebuie sa existe in folder
        let toateErorile = (ob.info_erori || []).slice();
        if (ob.eroare_default) toateErorile.push(ob.eroare_default);
        for (let eroare of toateErorile) {
            if (eroare.imagine && !fs.existsSync(path.join(caleBazaAbs, eroare.imagine))) {
                console.error("EROARE erori.json: imaginea \"" + eroare.imagine + "\" (eroarea " +
                    (eroare.identificator || "default") + ") nu exista in " + caleBazaAbs + ".");
            }
        }
    }

    // proprietati scrise de mai multe ori in acelasi obiect (se verifica pe string,
    // pentru ca JSON.parse pastreaza doar ultima valoare)
    let text = continut;
    let obiecte = text.match(/\{[^{}]*\}/g);   // obiectele fara alte obiecte in ele
    while (obiecte) {
        for (let textObiect of obiecte) {
            let chei = [...textObiect.matchAll(/"([^"]+)"\s*:/g)].map(function (m) { return m[1]; });
            let vazute = [];
            for (let cheie of chei) {
                if (vazute.includes(cheie)) {
                    console.error("EROARE erori.json: proprietatea \"" + cheie + "\" apare de mai multe ori in obiectul:\n" + textObiect);
                }
                vazute.push(cheie);
            }
        }
        // obiectele verificate se inlocuiesc cu "...", ca la pasul urmator sa fie verificat
        // si obiectul care le contine (de exemplu obiectul principal)
        text = text.replace(/\{[^{}]*\}/g, "...");
        obiecte = text.match(/\{[^{}]*\}/g);
    }

    // erori cu acelasi identificator
    let vErori = ob.info_erori || [];
    let verificate = [];
    for (let eroare of vErori) {
        if (verificate.includes(eroare.identificator)) continue;
        let laFel = vErori.filter(function (e) { return e.identificator == eroare.identificator; });
        if (laFel.length > 1) {
            let mesaj = "EROARE erori.json: mai multe erori au identificatorul " + eroare.identificator + ":";
            for (let e of laFel) {
                mesaj += "\n   - status: " + e.status + ", titlu: \"" + e.titlu + "\", text: \"" + e.text + "\", imagine: \"" + e.imagine + "\"";
            }
            console.error(mesaj);
        }
        verificate.push(eroare.identificator);
    }
}

verificaErori();
initErori();

function afisareEroare(res, identificator, titlu, text, imagine) {
    let eroare = obGlobal.obErori.info_erori.find(function (elem) {
        return elem.identificator == identificator;
    });
    if (eroare) {
        if (eroare.status)
            res.status(identificator);
    }
    else {
        eroare = obGlobal.obErori.eroare_default;
    }
    // argumentele date au prioritate fata de datele din JSON
    let titluCustom = titlu || eroare.titlu;
    let textCustom = text || eroare.text;
    let imagineCustom = imagine || eroare.imagine;
    res.render("pagini/eroare", {
        titlu: titluCustom,
        text: textCustom,
        imagine: imagineCustom
    });
}


/* ------------------------- galeria ------------------------- */

function initImagini() {
    let continut = fs.readFileSync(path.join(__dirname, "resurse/json/galerie.json")).toString("utf-8");
    obGlobal.obImagini = JSON.parse(continut);
    for (let imag of obGlobal.obImagini.imagini) {
        let numeFis = path.parse(imag.cale_relativa).name;   // "vie.jpg" -> "vie"
        // caile din pagina (stil cerere catre server)
        imag.fisier = path.posix.join("/", obGlobal.obImagini.cale_galerie, imag.cale_relativa);
        imag.fisier_mediu = path.posix.join("/", obGlobal.obImagini.cale_galerie, "mediu", numeFis + ".webp");
        imag.fisier_mic = path.posix.join("/", obGlobal.obImagini.cale_galerie, "mic", numeFis + ".webp");
        // daca nu exista text alternativ, se foloseste numele imaginii
        if (!imag.alternativ)
            imag.alternativ = imag.nume_imag;
    }
}

// BONUS: verificarea fisierului galerie.json la pornirea serverului
function verificaImagini() {
    let ob = obGlobal.obImagini;
    let caleGalerie = path.join(__dirname, ob.cale_galerie);
    if (!fs.existsSync(caleGalerie)) {
        console.error("EROARE galerie.json: folderul din cale_galerie (" + caleGalerie + ") nu exista.");
        return;
    }
    for (let imag of ob.imagini) {
        if (!fs.existsSync(path.join(caleGalerie, imag.cale_relativa))) {
            console.error("EROARE galerie.json: imaginea \"" + imag.cale_relativa + "\" (" + imag.nume_imag + ") nu exista in " + caleGalerie + ".");
        }
    }
}

initImagini();
verificaImagini();

// imaginile care se afiseaza la ora curenta (intervalele sunt inchise: [14,16] inseamna 14:00 - 16:59)
function imaginiOraCurenta() {
    let data = new Date();
    // pentru test se poate pune alta ora, de exemplu: data = new Date("2026-12-13T03:15:00");
	
	// data = new Date("2026-12-13T03:15:00");  // test
    
	let ora = data.getHours();
    let rez = obGlobal.obImagini.imagini.filter(function (imag) {
        return imag.intervale_ore.some(function (interval) {
            return ora >= interval[0] && ora <= interval[1];
        });
    });
    // numar par de imagini, ca sa se pastreze forma de zig-zag
    if (rez.length % 2 == 1)
        rez.pop();
    return rez;
}

// creeaza imaginile mici si medii (doar daca nu exista deja) cu pachetul sharp
async function genereazaImaginiMici(vImagini) {
    let caleGalerie = path.join(__dirname, obGlobal.obImagini.cale_galerie);
    for (let dim of [["mediu", 400], ["mic", 300]]) {
        let folder = path.join(caleGalerie, dim[0]);
        if (!fs.existsSync(folder))
            fs.mkdirSync(folder);
        for (let imag of vImagini) {
            let caleNoua = path.join(folder, path.parse(imag.cale_relativa).name + ".webp");
            if (!fs.existsSync(caleNoua)) {
                await sharp(path.join(caleGalerie, imag.cale_relativa)).resize(dim[1]).toFile(caleNoua);
            }
        }
    }
}

// galeria animata: un numar par aleator de imagini intre 6 si 14;
// se iau primele imagini cu indice impar din JSON (1, 3, 5, ...)
function imaginiGalerieAnimata() {
    let nrImagini = 2 * Math.floor(Math.random() * 5) + 6;   // 6, 8, 10, 12 sau 14
    let rez = [];
    for (let i = 1; i < obGlobal.obImagini.imagini.length && rez.length < nrImagini; i += 2) {
        rez.push(obGlobal.obImagini.imagini[i]);
    }
    // css-ul se genereaza din scss, pentru numarul ales de imagini
    let caleScss = path.join(obGlobal.folderScss, "galerie-animata.scss");
    let textScss = "$nr-imagini: " + rez.length + ";\n" + fs.readFileSync(caleScss).toString("utf-8");
    try {
        let rezCss = sass.compileString(textScss);
        fs.writeFileSync(path.join(obGlobal.folderCss, "galerie-animata.css"), rezCss.css);
    }
    catch (err) {
        console.error("Eroare la compilarea galeriei animate:", err.message);
    }
    return rez;
}


/* ------------------------- compilare scss ------------------------- */

function compileazaScss(caleScss, caleCss) {
    if (!caleCss) {
        // BONUS: numele se ia fara ultima extensie, deci merge si pentru "stil.frumos.scss"
        let numeFis = path.basename(caleScss, path.extname(caleScss));
        caleCss = numeFis + ".css";
    }
    if (!path.isAbsolute(caleScss))
        caleScss = path.join(obGlobal.folderScss, caleScss);
    if (!path.isAbsolute(caleCss))
        caleCss = path.join(obGlobal.folderCss, caleCss);

    // backup pentru css-ul vechi
    let caleBackup = path.join(obGlobal.folderBackup, "resurse/css");
    if (!fs.existsSync(caleBackup)) {
        fs.mkdirSync(caleBackup, { recursive: true });
    }
    if (fs.existsSync(caleCss)) {
        // BONUS: timestamp in numele backup-ului (a.css -> a_1681124489791.css)
        let numeCss = path.basename(caleCss, ".css");
        let caleFisBackup = path.join(caleBackup, numeCss + "_" + (new Date()).getTime() + ".css");
        try {
            fs.copyFileSync(caleCss, caleFisBackup);
        }
        catch (err) {
            console.error("Nu s-a putut copia " + caleCss + " in backup:", err.message);
        }
    }

    try {
        // quietDeps: nu afisam avertismentele din fisierele bootstrap
        let rez = sass.compile(caleScss, { sourceMap: false, quietDeps: true, silenceDeprecations: ["import", "global-builtin", "color-functions", "if-function"] });
        fs.writeFileSync(caleCss, rez.css);
        console.log("Compilat:", path.basename(caleScss), "->", path.basename(caleCss));
    }
    catch (err) {
        console.error("Eroare la compilarea " + caleScss + ":", err.message);
    }
}

// la pornirea serverului se compileaza toate fisierele scss
vFisiere = fs.readdirSync(obGlobal.folderScss);
for (let numeFis of vFisiere) {
    if (path.extname(numeFis) == ".scss") {
        compileazaScss(numeFis);
    }
}

// la modificarea unui fisier scss, il compilam din nou
fs.watch(obGlobal.folderScss, function (eveniment, numeFis) {
    if (eveniment == "change" || eveniment == "rename") {
        let caleCompleta = path.join(obGlobal.folderScss, numeFis);
        if (fs.existsSync(caleCompleta) && path.extname(numeFis) == ".scss") {
            compileazaScss(caleCompleta);
        }
    }
});


/* ------------------------- cereri ------------------------- */

// eroare 405: deocamdata site-ul nu are formulare, deci accepta doar cereri GET
app.use(function (req, res, next) {
    if (req.method != "GET" && req.method != "HEAD") {
        afisareEroare(res, 405);
    }
    else {
        next();
    }
});

// eroare 414: adresa ceruta e prea lunga (nu o mai cautam pe disc)
app.use(function (req, res, next) {
    if (req.url.length > 300) {
        afisareEroare(res, 414);
    }
    else {
        next();
    }
});

app.use("/resurse", express.static(path.join(__dirname, "resurse")));

app.get(["/", "/index", "/home"], async function (req, res) {
    let imagini = imaginiOraCurenta();
    await genereazaImaginiMici(imagini);
    res.render("pagini/index", {
        ip: req.ip,
        imagini: imagini,
        imaginiAnimate: imaginiGalerieAnimata()
    });
});

// pagina separata a galeriei (foloseste acelasi fragment ca prima pagina)
app.get("/galerie", async function (req, res) {
    let imagini = imaginiOraCurenta();
    await genereazaImaginiMici(imagini);
    res.render("pagini/galerie", { ip: req.ip, imagini: imagini });
});

app.get("/favicon.ico", function (req, res) {
    res.sendFile(path.join(__dirname, "resurse/ico/favicon.ico"));
});

// cererea generala: /pagina -> views/pagini/pagina.ejs (trebuie sa fie ultima)
app.get("/*pagina", function (req, res) {
    console.log("Cerere:", req.url);
    if (path.extname(req.url) == ".ejs") {
        afisareEroare(res, 400);
    }
    else if (req.url.startsWith("/resurse") && path.extname(req.url) == "") {
        // cerere catre un folder din resurse
        afisareEroare(res, 403);
    }
    else {
        try {
            res.render("pagini" + req.url, { ip: req.ip }, function (err, rezRandare) {
                if (err) {
                    if (err.message.startsWith("Failed to lookup view")) {
                        afisareEroare(res, 404);
                    }
                    else {
                        console.log(err.message);
                        afisareEroare(res);
                    }
                }
                else {
                    res.send(rezRandare);
                }
            });
        }
        catch (err) {
            if (err.message.startsWith("Cannot find module")) {
                afisareEroare(res, 404);
            }
            else {
                afisareEroare(res);
            }
        }
    }
});

app.listen(8080);
console.log("Serverul a pornit: http://localhost:8080");
