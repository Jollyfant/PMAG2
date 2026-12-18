var Measurement = function(step, coordinates, error) {

  /*
   * Class Measurement
   * Container for a single demagnetization step
   */

  this.step = step.trim();

  this.x = Number(coordinates.x);
  this.y = Number(coordinates.y);
  this.z = Number(coordinates.z);

  if(isNaN(this.x) || isNaN(this.y) || isNaN(this.z)) {
    throw new Exception("Components are not a number for demagnetization step: " + step + ".");
  }

  this.error = Number(error);

  this.visible = true;
  this.selected = false;

}

function importSpinner(file) {

  /*
   * function 
   *
   */

  let lines = file.data.split(LINE_REGEXP).filter(Boolean);
  let blocks = new Array();

  for(let i = 0; i < lines.length; i++) {
    if(lines[i].split(",").length === 1) {
      blocks.push(i);
    }
  }

  let specs = new Array();
  for(let i = 0; i < blocks.length; i++) {
    if(i === blocks.length - 1) {
      specs.push(lines.slice(blocks[i]));
    } else {
      specs.push(lines.slice(blocks[i], blocks[i + 1]));
    }
  }

  specs.forEach(function(x) {

    let name = x[0];
    let steps = new Array();

    x.slice(1).forEach(function(line) {

      let parameters = line.split(","); 
      let step = parameters[2];

      let cartesianCoordinates = new Coordinates(
        1E6 * Number(parameters[3]),
        1E6 * Number(parameters[4]),
        1E6 * Number(parameters[5]),
      );

      steps.push(new Measurement(step, cartesianCoordinates, null));

    });

    // Add the data to the application
    specimens.push({
      "demagnetizationType": null,
      "coordinates": "specimen",
      "format": "SPINNER",
      "version": __VERSION__,
      "created": new Date().toISOString(),
      "steps": steps,
      "level": null,
      "longitude": null,
      "latitude": null,
      "age": null,
      "ageMin": null,
      "ageMax": null,
      "lithology": null,
      "sample": name,
      "name": name,
      "volume": null,
      "beddingStrike": 0,
      "beddingDip": 0,
      "coreAzimuth": 0,
      "coreDip": 90, 
      "interpretations": new Array(),
	  "originalFile": file.name
    });

  });

}

function importUNESP(file) {

  // Cenieh samples need to be sorted
  let UNESPspecimens = new Object();

  let lines = file.data.split(LINE_REGEXP).filter(Boolean);
  let demagnetizationType = lines[0].split(/\t+/)[1] === "AF Z" ? "alternating" : "thermal";

  // Skip the header
  lines.slice(1).forEach(function(line) {

    let parameters = line.split(/\t+/);
    let sampleName = parameters[0];

    // Add a sample to the has map
    if(!UNESPspecimens.hasOwnProperty(sampleName)) {

      UNESPspecimens[sampleName] = new Object({
        "demagnetizationType": demagnetizationType,
        "coordinates": "specimen",
        "format": "UNESP",
        "version": __VERSION__,
        "created": new Date().toISOString(),
        "steps": new Array(),
        "name": sampleName,
        "volume": Number(parameters[33]),
        "longitude": null,
        "latitude": null,
        "age": null,
        "ageMin": null,
        "ageMax": null,
        "lithology": null,
        "sample": sampleName,
        "beddingStrike": Number(parameters[7]),
        "beddingDip": Number(parameters[8]),
        "coreAzimuth": Number(parameters[5]),
        "coreDip": Number(parameters[6]),
        "interpretations": new Array(),
	"originalFile": file.name
      });

    }

    // Extract the measurement parameters
    let step = parameters[1];

    let declination = Number(parameters[9]);
    let inclination = Number(parameters[10]);
    let volume = Number(parameters[33]);

    // Intensity is in emu/cm which is 1E3 A/m. We need micro so another 1E6!
    let intensity = 1E6 * 1E3;

    // Assume A/m
    let cartesianCoordinates = new Coordinates(
      intensity * Number(parameters[2]),
      intensity * Number(parameters[3]),
      intensity * Number(parameters[4])
    );

    // Sanity check geographic coordinates
    let GDec = Number(parameters[19]);
    let GInc = Number(parameters[20]);

    let coreAzimuth = Number(parameters[5]);
    let coreDip = Number(parameters[6]);

    let GDirection = cartesianCoordinates.rotateTo(coreAzimuth, coreDip).toVector(Direction);

    if(Math.abs(GDec - GDirection.dec) > 1 || Math.abs(GInc - GDirection.inc) > 1) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in geographic vector component. Check results carefully!")
      }, 0);
    }
    
    UNESPspecimens[sampleName].steps.push(new Measurement(step, cartesianCoordinates, null));
	
  });

  // Add all specimens in the hashmap to the application
  Object.values(UNESPspecimens).forEach(function(specimen) {
    specimens.push(specimen);
  });

}

function importGTK(file) {

  function capitalize(string) {
    return string.charAt(0).toUpperCase() + string.slice(1)
  }

  var lines = file.data.split(/\r?\n/);

  let name = lines[1].split(":")[1].trim();
  let lithology = capitalize(lines[2].split(":")[1].trim().toLowerCase());

  let metadata = lines[7].split(/\s+/);
  let latitude = Number(metadata[1]);
  let longitude = Number(metadata[2]);
  let coreAzimuth = (270 + Number(metadata[3])) % 360;
  let coreDip = 90 - Number(metadata[4]);
  let beddingStrike = Number(metadata[5]);
  let beddingDip = Number(metadata[6]);
  let volume = Number(metadata[7]);
  let mass = Number(metadata[8]);
 
  let demagnetizationType = lines[8].slice(0, 2) === "AF" ? "alternating" : "thermal";

  let steps = new Array();

  // Parse data lines
  for(var i = 9; i < lines.length - 1; i++) {
    let line = lines[i];
    let step = line.slice(0, 4);
    let dec = Number(line.slice(6, 12));
    let inc = Number(line.slice(13, 19));
    // Intensity in mA/m (Satu, pers. comm. 2020) (not used)
    let intensity = 1E3 * Number(line.slice(24, 30));

    let y = 1E3 * Number(line.slice(50, 57));
    let x = -1E3 * Number(line.slice(61, 68));
    let z = 1E3 * Number(line.slice(72, 79));

    let coordinates = new Coordinates(x, y, z);
    let dir = coordinates.rotateTo(coreAzimuth, coreDip).toVector(Direction);

    // Verify
    if(dir.dec.toFixed(0) !== dec.toFixed(0) || dir.inc.toFixed(0) !== inc.toFixed(0)) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in geographic vector component. Check results carefully!")
      }, 0);
    }

    steps.push(new Measurement(step, coordinates, null));

  }

  // Add the data to the application
  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "GTK",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": longitude,
    "latitude": latitude,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": lithology,
    "sample": name,
    "name": name,
    "volume": volume,
    "beddingStrike": beddingStrike,
    "beddingDip": beddingDip,
    "coreAzimuth": coreAzimuth,
    "coreDip": coreDip, 
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importMontpellier(file) {

  var object = new Object();

  var lines = file.data.split("\n");

  for(var i = 1; i < lines.length - 1; i++) {

    let line = lines[i].split(/\s+/);

    let sample = line[0];
    let step = line[1];

    let intensity = 1E6 * Number(line[2]);
    let dec = Number(line[3]);
    let inc = Number(line[4]);
    let azimuth = Number(line[5]);
    let plunge = Number(line[6]);
    let strike = Number(line[7]);
    let dip = Number(line[8]);
    
    if(!object.hasOwnProperty(sample)) {
      object[sample] = {
        "demagnetizationType": null,
        "coordinates": "specimen",
        "format": "RENNES",
        "version": __VERSION__,
        "created": new Date().toISOString(),
        "steps": new Array(),
        "level": null,
        "longitude": null,
        "latitude": null,
        "age": null,
        "ageMin": null,
        "ageMax": null,
        "lithology": null,
        "sample": sample,
        "name": sample,
        "volume": null,
        "beddingStrike": strike,
        "beddingDip": dip,
        "coreAzimuth": azimuth,
        "coreDip": plunge,
        "interpretations": new Array(),
		"originalFile": file.name
      }
    }
 
    let coordinates = new Direction(dec, inc, intensity).toCartesian();

    object[sample].steps.push(new Measurement(step, coordinates, null));

  }

  // Add all to the application
  Object.values(object).forEach(function(x) {
    specimens.push(x);
  });

}

function importRennes(file) {

  // Block delimiter
  var blockDelimiter = "--------------  Parameters sample & data   ----------------";

  file.data.split(blockDelimiter).slice(1).forEach(function(block) {

    // Remove whatever
    block = block.trim();
    var lines = block.split(LINE_REGEXP);

    var sample = lines[1].split(/\s+/)[2];
    var name = lines[2].split(/\s+/)[2];
    var volume = lines[3].split(/\s+/)[2];
    var latitude = lines[4].split(/\s+/)[2];
    var longitude = lines[4].split(/\s+/)[5];

    // Lazily implement AGICO: may defer call to convertAgico but that does not support P1, P3 yet
    if(!lines[9].includes("A12_0_3_9")) {
      throw new Exception("Currently only supporting Agico format 12, 0, 3, 9. The other orientations still need to be implemented for this format.");
    }

    // Agico flipping!
    var coreAzimuth = (Number(lines[10].split(/\s+/)[3]) - 90);
    var coreDip = 90 - Number(lines[11].split(/\s+/)[3]);
    var beddingStrike = Number(lines[12].split(/\s+/)[3]);
    var beddingDip = Number(lines[13].split(/\s+/)[3]);
    var steps = new Array();

    for(var i = 21; i < lines.length; i++) {

      var parameters = lines[i].split(/\s+/);
      var step = parameters[1];
      var intensity = Number(parameters[4]) * 1E6;
      var dec = Number(parameters[6]);
      var inc = Number(parameters[7]);

      var coordinates = new Direction(dec, inc, intensity).toCartesian();

      steps.push(new Measurement(step, coordinates, null));

    }

    // Add the data to the application
    specimens.push({
      "demagnetizationType": null,
      "coordinates": "specimen",
      "format": "RENNES",
      "version": __VERSION__,
      "created": new Date().toISOString(),
      "steps": steps,
      "level": null,
      "longitude": longitude,
      "latitude": latitude,
      "age": null,
      "ageMin": null,
      "ageMax": null,
      "lithology": null,
      "sample": sample,
      "name": name,
      "volume": volume,
      "beddingStrike": beddingStrike,
      "beddingDip": beddingDip,
      "coreAzimuth": coreAzimuth,
      "coreDip": coreDip, 
      "interpretations": new Array(),
	  "originalFile": file.name
    });

  });

}

function importMagic(file) {

  function NaNTo(value, to) {
    if(isNaN(value)) return to;
    return value;
  }

  function firstNumber() {
    // Returns the first argument that is a non-empty number, or null
    for(var i = 0; i < arguments.length; i++) {
      var value = arguments[i];
      if(value === undefined || value === null || String(value).trim() === "") continue;
      if(!isNaN(value)) return Number(value);
    }
    return null;
  }

  function roundStep(value) {
    // A step in mT or °C converted from T or K, without the floating point error of the conversion
    return Math.round(value * 1E6) / 1E6;
  }

  function CSV2Object(header, x) {
    var object = new Object();
    var parameters = x.split(/\t/);
    parameters.forEach(function(parameter, i) {
      object[header[i]] = parameters[i];
    });
    return object;
  }

  const MAGIC_TABLE_DELIMITER = ">>>>>>>>>>";
  const TABLES_REQUIRED = new Array("sites", "samples", "specimens", "measurements");

  var tables = file.data.split(MAGIC_TABLE_DELIMITER);

  var magicSpecimens = new Object();
  var magicSamples = new Object();
  var magicSites = new Object();

  var availableTables = tables.map(function(section) {
    return section.split(LINE_REGEXP).filter(Boolean).shift().split(/\t/).pop().trim();
  });

  TABLES_REQUIRED.forEach(function(name) {
    if(!availableTables.includes(name)) {
      throw(new Exception("MagIC file does not include table " + name + " and cannot be parsed."));
    }
  });

  tables.forEach(function(section) {

    var lines = section.split(LINE_REGEXP).filter(Boolean);
    if(lines.length < 2) return;

    var sectionHeader = lines[0].split(/\t/);
    var header = lines[1].split(/\t/).map(h => h.trim());
    var tableName = sectionHeader[1] ? sectionHeader[1].trim() : "";

    switch(tableName) {

      case "contribution":
        return lines.slice(2).forEach(function(x) {
          var contribution = CSV2Object(header, x);
          if(contribution["data_model_version"] !== "3.0") {
            throw(new Exception("MagIC data model is not 3.0 and unsupported."));
          }
        });

      case "locations":
        return;

      case "sites":
        return lines.slice(2).forEach(function(x) {
          var object = CSV2Object(header, x);
          magicSites[object.site] = object;
        });

      case "samples":
        return lines.slice(2).forEach(function(x) {
          var object = CSV2Object(header, x);
          magicSamples[object.sample] = object;
        });

      case "specimens":
        return lines.slice(2).forEach(function(x) {
          var object = CSV2Object(header, x);

          if(!magicSamples.hasOwnProperty(object.sample)) {
            throw("Referenced sample " + object.sample + " does not exist.");
          }
          var sample = magicSamples[object.sample];

          if(!magicSites.hasOwnProperty(sample.site)) {
            throw("Referenced site " + sample.site + " does not exist.");
          }
          var site = magicSites[sample.site];

          var longitude = firstNumber(site.lon);
          if(longitude !== null && longitude > 180) longitude -= 360;
          var latitude = firstNumber(site.lat);
          if(latitude !== null && latitude > 90) latitude -= 180;
          latitude = NaNTo(latitude, null);
          longitude = NaNTo(longitude, null);

          var age = firstNumber(site["age"]);
          var ageLow = firstNumber(site["age_low"]);
          var ageHigh = firstNumber(site["age_high"]);
          var sigma = firstNumber(site["age_sigma"]);
          if(ageLow === null && sigma !== null && age !== null) ageLow = age - sigma;
          if(ageHigh === null && sigma !== null && age !== null) ageHigh = age + sigma;
          age = NaNTo(age, null);
          ageLow = NaNTo(ageLow, null);
          ageHigh = NaNTo(ageHigh, null);

          // Stratigraphic level: sample height, then site height, then "level" from old PMAG2 exports
          var level = firstNumber(sample.height, site.height, sample.level);
          // Specimen volume in m³, or null when not given
          var volume = Number(object.volume) > 0 ? Number(object.volume) : null;

          // MagIC dip is the plunge of the specimen X-axis: coreDip = dip + 90.
          // A missing dip gives coreDip 90 and a missing azimuth 0: geographic = specimen coordinates.
          var dip = Number(sample["dip"]) || 0;

          try {
            var methods = object["method_codes"].split(":");
          } catch(e) {
            var methods = [];
          }

          // A specimen has one row per component and coordinate system (dir_tilt_correction -1, 0, 100):
          // keep every component, once
          var fit = {
            "minStep": Number(object["meas_step_min"]),
            "maxStep": Number(object["meas_step_max"]),
            "anchored": methods.includes("DE-BFL-A") || (methods.includes("DE-BFP") && object["dir_mad_anc"] !== undefined && object["dir_mad_anc"] !== ""),
            "type":
              (methods.includes("DE-BFP") || methods.includes("DE-BFP-G"))
                ? "TAU3"
                : (methods.includes("DE-BFL") || methods.includes("DE-BFL-A"))
                  ? "TAU1"
                  : null,
            "unit": object["meas_step_unit"],
            "group": (object["dir_comp"] || "").trim() || "ChRM",
            "nMeasurements": firstNumber(object["dir_n_measurements"])
          };

          if(magicSpecimens.hasOwnProperty(object.specimen)) {
            // The volume of the first row of the specimen that gives one
            if(magicSpecimens[object.specimen].volume === null && volume !== null) {
              magicSpecimens[object.specimen].volume = 1E6 * volume;
            }
            var fits = magicSpecimens[object.specimen].fits;
            var key = [fit.group, fit.type, fit.minStep, fit.maxStep, fit.unit].join("|");
            if(fit.type !== null && !fits.some(x => [x.group, x.type, x.minStep, x.maxStep, x.unit].join("|") === key)) {
              fits.push(fit);
            }
            return;
          }

          // Lithology of the sample, or else of its site (the first one when several are listed)
          var lithology = (sample["lithologies"] || site["lithologies"] || "").split(":")[0].trim() || null;

          magicSpecimens[object.specimen] = {
            "demagnetizationType": null,
            "coordinates": "specimen",
            "format": "MAGIC",
            "version": __VERSION__,
            "fits": fit.type === null ? [] : [fit],
            "created": new Date().toISOString(),
            "steps": new Array(),
            "level": level,
            "longitude": longitude,
            "latitude": latitude,
            "age": age,
            "sample": object.sample,
            "ageMin": ageLow,
            "ageMax": ageHigh,
            "lithology": lithology,
            "name": object.specimen,
            "volume": volume === null ? null : 1E6 * volume,
            "beddingStrike": roundToPrecisionOf(((Number(sample["bed_dip_direction"]) - 90) % 360 + 360) % 360, sample["bed_dip_direction"]) || 0,
            "beddingDip": Number(sample["bed_dip"]) || 0,
            "coreAzimuth": Number(sample["azimuth"]) || 0,
            "coreDip": roundToPrecisionOf(dip + 90, dip),
            "interpretations": new Array()
          };
        });

      case "measurements":
        return lines.slice(2).forEach(function(x) {
          var object = CSV2Object(header, x);

          if(!magicSpecimens.hasOwnProperty(object.specimen)) {
            return;
          }

          var specimen = magicSpecimens[object.specimen];

          var types = [];
          try {
            types = object["method_codes"].split(":");
          } catch(e) {}

          var step, demagnetizationType;

          // Rounded to 1E-6 mT or °C, so that e.g. 0.009000000000000001 T is the step 9, not 9.000000000000002
          if(types.includes("LP-DIR-AF")) {
            step = roundStep(Number(object["treat_ac_field"]) * 1000);
            demagnetizationType = "alternating";
          } else if(types.includes("LP-DIR-T")) {
            step = roundStep(Number(object["treat_temp"]) - 273);
            demagnetizationType = "thermal";
          } else {
            return;
          }

          // Intensity in μA/m from magn_volume (A/m), or from magn_moment (Am²) and the volume in cc (10 cc when not given)
          if(object["magn_volume"] !== undefined && object["magn_volume"] !== "") {
            var intensity = 1E6 * Number(object["magn_volume"]);
          } else {
            if(specimen.volume === null) {
              specimen.volume = 10;
              specimen.volumeAssumed = true;
            }
            var intensity = 1E12 * Number(object["magn_moment"]) / specimen.volume;
          }
          var coordinates = new Direction(object["dir_dec"], object["dir_inc"], intensity).toCartesian();
          var measurement = new Measurement(step.toString(), coordinates, null);
          // Steps of quality b were hidden (excluded) in Paleomagnetism.org
          if(object["quality"] === "b") measurement.visible = false;
          // The type of each step, to match fits on mixed alternating field and thermal specimens (removed below)
          measurement.demagnetizationType = demagnetizationType;
          specimen.steps.push(measurement);
          specimen.demagnetizationType = demagnetizationType;
        });

    }

  });

  // Re-apply existing interpretations (without UI side effects): one for each component
  var unmatchedFits = new Array();
  var droppedFits = new Array();

  Object.values(magicSpecimens).forEach(function(specimen) {

    specimen.fits.forEach(function(fit) {

      // The type of the steps of this fit, from the unit of its bounds (T: alternating field, K: thermal)
      var fitType = fit.unit === "T" ? "alternating" : (fit.unit === "K" ? "thermal" : specimen.demagnetizationType);

      // Convert stored min/max step units to internal units (mT and °C)
      var minStep = fit.minStep;
      var maxStep = fit.maxStep;
      if(fit.unit === "T") {
        minStep = roundStep(minStep * 1000);
        maxStep = roundStep(maxStep * 1000);
      } else if(fit.unit === "K") {
        minStep = roundStep(minStep - 273);
        maxStep = roundStep(maxStep - 273);
      }

      // The fit runs from the step at its lower bound to the step at its upper bound in the order
      // of measurement (as PmagPy writes the bounds), so a step measured before the first one (e.g. the
      // NRM before a low-temperature step) is left out. Hidden steps (quality b) are left out. When a
      // bound was measured more than once, the file does not say which of these steps starts or ends the
      // fit: the first pair of a lower and an upper bound that gives dir_n_measurements steps is taken, or
      // else the first lower bound and the last upper bound. When a bound is not a measured step, or only
      // the steps within the range give dir_n_measurements (bounds written as the lowest and highest
      // treatment), the steps within the range are taken.
      var sameStep = (a, b) => Math.abs(Number(a) - b) < 1E-3;
      var candidates = specimen.steps.filter(x => x.visible && (fitType === null || x.demagnetizationType === fitType));
      var starts = candidates.map((x, i) => i).filter(i => sameStep(candidates[i].step, minStep));
      var ends = candidates.map((x, i) => i).filter(i => sameStep(candidates[i].step, maxStep));
      var first = starts.length > 0 ? starts[0] : -1;
      var last = -1;
      starts.some(function(start) {
        var end = ends.find(i => i - start + 1 === fit.nMeasurements);
        if(end === undefined) return false;
        first = start;
        last = end;
        return true;
      });
      if(last === -1 && first >= 0 && ends.length > 0 && ends[ends.length - 1] >= first) last = ends[ends.length - 1];

      var inOrder = (first >= 0 && last >= first) ? candidates.slice(first, last + 1) : null;
      var inRange = (!isNaN(minStep) && !isNaN(maxStep)) ? candidates.filter(x => minStep <= Number(x.step) && Number(x.step) <= maxStep) : [];

      var selectedSteps;
      if(inOrder !== null && (fit.nMeasurements === null || inOrder.length === fit.nMeasurements || inRange.length !== fit.nMeasurements)) {
        selectedSteps = inOrder;
      } else {
        selectedSteps = inRange;
      }

      if(specimen.steps.length > 0 && fit.nMeasurements !== null && selectedSteps.length !== fit.nMeasurements) {
        console.warn("Component " + fit.group + " of " + specimen.name + " was fitted to " + fit.nMeasurements + " steps in the MagIC file, but " + selectedSteps.length + " steps fall within its bounds.");
        if(selectedSteps.length >= 2) {
          unmatchedFits.push(specimen.name + " (" + fit.group + ")");
        }
      }

      if(selectedSteps.length < 2 || fit.type === null) {
        if(specimen.steps.length > 0 && fit.type !== null) {
          droppedFits.push(specimen.name + " (" + fit.group + ")");
        }
        return;
      }

      try {
        specimen.interpretations.push(makeComponent(specimen, selectedSteps, {"type": fit.type, "anchored": fit.anchored, "group": fit.group}));
      } catch(e) {
        console.warn("Could not auto-apply interpretation " + fit.group + " for " + specimen.name + ": " + e);
        droppedFits.push(specimen.name + " (" + fit.group + ")");
      }

    });

    specimen.steps.forEach(function(step) {
      delete step.demagnetizationType;
    });

    delete specimen.fits;

  });

  // Components that could not be re-made on the steps the file gives for them: the user should check these
  function listOf(names) {
    return names.slice(0, 5).join(", ") + (names.length > 5 ? ", ..." : "");
  }
  var warnings = new Array();
  if(unmatchedFits.length > 0) {
    warnings.push("<b>" + file.name + "</b>: " + unmatchedFits.length + " component(s) are re-made on a different number of steps than the MagIC file gives (dir_n_measurements), so their directions can differ from those in the file: " + listOf(unmatchedFits) + ".");
  }
  if(droppedFits.length > 0) {
    warnings.push("<b>" + file.name + "</b>: " + droppedFits.length + " component(s) could not be re-made from the measurements and are left out: " + listOf(droppedFits) + ".");
  }
  // One message, shown after the page's own message on the import (a notification replaces the previous one)
  if(warnings.length > 0) {
    setTimeout(function() {
      notify("warning", warnings.join("<br>"));
    }, 0);
  }

  // Add all specimens with steps to the application
  Object.values(magicSpecimens).forEach(function(specimen) {
    if(specimen.steps.length === 0) return;
    specimens.push(specimen);
  });

}

function importPaleoMag(file) {

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var sampleName = lines[0].trim();
  var parameters = lines[1].split(/\s+/).slice(1);

  var level = Number(parameters[0]);

  // CIT Convention?
  // Not working!
  var coreAzimuth = ((Number(parameters[1]) + 270) % 360);
  var coreDip = 90 - Number(parameters[2]);
  var beddingStrike = (Number(parameters[3]))
  var beddingDip = Number(parameters[4]);
  var volume = Number(parameters[5]);

  var steps = lines.slice(2).map(function(line) {

    var stepType = line.slice(0, 2);
    var step = line.slice(2, 6).trim() || "0";

    // This is core plate or something!?!?
    var dec = Number(line.slice(46, 51));
    var inc = Number(line.slice(52, 57));

    // Intensity in emu/cm3 -> convert to micro A/m (1E9)
    var intensity = 1E9 * Number(line.slice(31, 39));
    var a95 = Number(line.slice(40, 45));
    var info = line.slice(85, 113).trim();

    var coordinates = new Direction(dec, inc, intensity).toCartesian();

    return new Measurement(step, coordinates, null);

  });

  // Add the data to the application
  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "UNKNOWN",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": level,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": volume,
    "beddingStrike": beddingStrike,
    "beddingDip": beddingDip,
    "coreAzimuth": coreAzimuth,
    "coreDip": coreDip, 
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importUnknown(file) {

  /*
   * function importUnknown
   * Imports an unknown file format to the
   */

  function getDemagnetizationType(lines) {

    /*
     * function getDemagnetizationType
     * Determines which column has the "step" attribute: each demagnetization step
     * has an T, AFD, ARM, and IRM entry but one only "changes"
     * So we look for the one with the most change
     */

    var sets = new Array(
      new Set(),
      new Set(),
      new Set(),
      new Set()
    );

    // Go over the four columns (T, AFD, ARM, IRM)
    for(var i = 0; i < 4; i++) {

      var set = new Set();

      lines.forEach(function(line) {

        var parameters = line.split(/\s+/);
        sets[i].add(parameters[i + 1]);
        
      });

    }

    // Get the sizes from the map
    sizes = sets.map(x => x.size);

    // Return the index of the column
    return sizes.indexOf(Math.max.apply(null, sizes)) + 1;

  }

  var lines = file.data.split(LINE_REGEXP).slice(1).filter(Boolean);

  // Bedding parameters are given per line: check if the value is unique
  var beddingStrikes = new Set();
  var beddingDips = new Set();
  var coreAzimuths = new Set();
  var coreDips = new Set();

  // Determine the type of demagnetization
  var degmagnetizationTypeIndex = getDemagnetizationType(lines);

  var steps = lines.map(function(line) {

    var parameters = line.split(/\s+/);

    let coreAzimuth = Number(parameters[7]);
    // Hmm? Southern hemisphere difference? Core dips are probably flipped (and Hade!)
    let coreDip = 180 - (90 - Number(parameters[8]));
    let beddingStrike = Number(parameters[9]);
    let beddingDip = Number(parameters[10]);

    coreAzimuths.add(coreAzimuth);
    coreDips.add(coreDip);

    beddingStrikes.add(beddingStrike);
    beddingDips.add(beddingDip);

    var step = parameters[degmagnetizationTypeIndex];

    // Intensity is in Am2 (assumed) correct for 10CC sample volume
    var x = Number(parameters[21]) * 1E9;
    var y = Number(parameters[22]) * 1E9;
    var z = Number(parameters[23]) * 1E9;
    var coordinates = new Coordinates(x, y, z);

    // Geographic and tectonic directions are in the file
    // We can be defensive and check these values against what we calculate
    var GDec = Number(parameters[37]);
    var GInc = Number(parameters[38]);
    var GDirection = coordinates.rotateTo(coreAzimuth, coreDip).toVector(Direction);

    // Check and verify geographic coordinates
    if(GDec.toFixed(2) !== GDirection.dec.toFixed(2) || GInc.toFixed(2) !== GDirection.inc.toFixed(2)) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in geographic vector component. Check results carefully!")
      }, 0);
    }

    var TDec = Number(parameters[43]);
    var TInc = Number(parameters[44]);
    var TDirection = coordinates.rotateTo(coreAzimuth, coreDip).correctBedding(beddingStrike, beddingDip).toVector(Direction);

    // Check and verify tectonic coordinates
    if(TDec.toFixed(2) !== TDirection.dec.toFixed(2) || TInc.toFixed(2) !== TDirection.inc.toFixed(2)) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in tectonic vector component. Check results carefully!")
      }, 0);
    }

    // Intensity is in A/m
    return new Measurement(step, coordinates, null);

  });

  let sampleName = lines[0].split(/\s+/)[0];
  let volume = lines[0].split(/\s+/)[5];

  // Add the data to the application
  specimens.push({
    "demagnetizationType": (degmagnetizationTypeIndex === 1 ? "thermal" : "alternating"),
    "coordinates": "specimen",
    "format": "UNKNOWN",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": volume,
    "beddingStrike": beddingStrikes.values().next().value,
    "beddingDip": beddingDips.values().next().value,
    "coreAzimuth": coreAzimuths.values().next().value,
    "coreDip": coreDips.values().next().value,
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importBlackMnt(file) {

  /*
   * Function importBlackMnt
   * Imports black mountain format to Paleomagnetism.org 2.0.0
   */

  var lines = file.data.split(LINE_REGEXP).slice(1).filter(Boolean);

  // Bedding parameters are given per line: check if the value is unique
  var beddingStrikes = new Set();
  var beddingDips = new Set();
  var coreAzimuths = new Set();
  var coreDips = new Set();

  var steps = lines.map(function(line) {

    var parameters = line.split(/\s+/);

    let coreAzimuth = Number(parameters[19]);
    // Hmm? Southern hemisphere difference? Core dips are probably flipped (and Hade!)
    let coreDip = 180 - (90 - Number(parameters[20]));
    let beddingStrike = Number(parameters[21]);
    let beddingDip = Number(parameters[22]);

    coreAzimuths.add(coreAzimuth);
    coreDips.add(coreDip);

    beddingStrikes.add(beddingStrike);
    beddingDips.add(beddingDip);

    var step = parameters[0];

    // Intensity is in A/m (assumed)
    var x = Number(parameters[1]) * 1E6;
    var y = Number(parameters[2]) * 1E6;
    var z = Number(parameters[3]) * 1E6;
    var coordinates = new Coordinates(x, y, z);

    // Geographic and tectonic directions are in the file
    // We can be defensive and check these values against what we calculate
    var GDec = Number(parameters[10]);
    var GInc = Number(parameters[11]);
    var GDirection = coordinates.rotateTo(coreAzimuth, coreDip).toVector(Direction);

    // Check and verify geographic coordinates
    if(GDec.toFixed(2) !== GDirection.dec.toFixed(2) || GInc.toFixed(2) !== GDirection.inc.toFixed(2)) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in geographic vector component. Check results carefully!")
      }, 0);
    }

    var TDec = Number(parameters[16]);
    var TInc = Number(parameters[17]);
    var TDirection = coordinates.rotateTo(coreAzimuth, coreDip).correctBedding(beddingStrike, beddingDip).toVector(Direction);

    // Check and verify tectonic coordinates
    if(TDec.toFixed(2) !== TDirection.dec.toFixed(2) || TInc.toFixed(2) !== TDirection.inc.toFixed(2)) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in tectonic vector component. Check results carefully!")
      }, 0);
    }

    // Intensity is in A/m
    return new Measurement(step, coordinates, null);

  });

  // Confirm that bedding is unique
  if(beddingStrikes.size > 1 || beddingDips.size > 1 || coreAzimuths.size > 1 || coreDips.size > 1) {
    throw(new Exception("Core or bedding parameters not unique in input file."));
  }

  let sampleName = file.name.split(".").shift();

  // Add the data to the application
  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "ANU",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": 10.0,
    "beddingStrike": beddingStrikes.values().next().value,
    "beddingDip": beddingDips.values().next().value,
    "coreAzimuth": coreAzimuths.values().next().value,
    "coreDip": coreDips.values().next().value,
    "interpretations": new Array(),
	"originalFile": file.name
	})
}

function importJR5(file) {

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var sampleName;
  var coreAzimuth;
  var coreDip;
  var beddingStrike;
  var beddingDip;

  // Collect by samples
  var collect = new Object();
  lines.forEach(function(line) {
    let sample = line.split(/\s+/)[0];
    if(!collect.hasOwnProperty(sample)) {
      collect[sample] = [];
    }
    collect[sample].push(line);
  });

  Object.values(collect).forEach(function(lines) {

    steps = lines.map(function(line) {

      sampleName = line.slice(0, 10).trim();
      var step = line.slice(10, 18).trim();
      var x = Number(line.slice(18, 24));
      var y = Number(line.slice(24, 30));
      var z = Number(line.slice(30, 36));
      var exp = 1E6 * Math.pow(10, Number(line.slice(36, 40)));
      coreAzimuth = Number(line.slice(40, 44));
      coreDip = Number(line.slice(44, 48));
      beddingStrike = Number(line.slice(48, 52));
      beddingDip = Number(line.slice(56, 60));

      var coordinates = new Coordinates(x * exp, y * exp, z * exp);

      return new Measurement(step, coordinates, null);

    });

    specimens.push({
      "demagnetizationType": null,
      "coordinates": "specimen",
      "format": "JR5",
      "version": __VERSION__,
      "created": new Date().toISOString(),
      "steps": steps,
      "level": null,
      "longitude": null,
      "latitude": null,
      "age": null,
      "ageMin": null,
      "ageMax": null,
      "lithology": null,
      "sample": sampleName,
      "name": sampleName,
      "volume": 10.0,
      "beddingStrike": beddingStrike,
      "beddingDip": beddingDip,
      "coreAzimuth": coreAzimuth,
      "coreDip": coreDip,
      "interpretations": new Array(),
	  "originalFile": file.name
    });

  });

}

function importJR6(file) {

  var specimensortObject = new Object();

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);

  lines.forEach(function(line) {

    var sampleName = line.slice(0, 10).trim();
    var step = line.slice(10, 18).trim();
    var x = Number(line.slice(18, 24));
    var y = Number(line.slice(24, 30));
    var z = Number(line.slice(30, 36));
    var exp = 1E6 * Math.pow(10, Number(line.slice(36, 40)));
    var coreAzimuth = Number(line.slice(40, 44));
    var coreDip = Number(line.slice(44, 48));
    var beddingStrike = Number(line.slice(48, 52));
    var beddingDip = Number(line.slice(56, 60));
    var a95 = Number(line.slice(76, 80));
    var coordinates = new Coordinates(x * exp, y * exp, z * exp);

    var P1 = Number(line.slice(64, 67));
    var P2 = Number(line.slice(68, 71));
    var P3 = Number(line.slice(71, 74));
    var P4 = Number(line.slice(74, 77));

    // Convert AGICO orientations
    orientations = convertAgico(P1, P2, P3, P4, coreAzimuth, coreDip, beddingStrike, beddingDip);

    if(!specimensortObject.hasOwnProperty(sampleName)) {
      specimensortObject[sampleName] = {
        "demagnetizationType": null,
        "coordinates": "specimen",
        "format": "JR6",
        "version": __VERSION__,
        "created": new Date().toISOString(),
        "steps": new Array(),
        "level": null,
        "longitude": null,
        "latitude": null,
        "age": null,
        "ageMin": null,
        "ageMax": null,
        "lithology": null,
        "sample": sampleName,
        "name": sampleName,
        "volume": 10.0,
        "beddingStrike": orientations.beddingStrike,
        "beddingDip": orientations.beddingDip,
        "coreAzimuth": orientations.coreAzimuth,
        "coreDip": orientations.coreDip,
        "interpretations": new Array(),
		"originalFile": file.name
      }

    }

    specimensortObject[sampleName].steps.push(
      new Measurement(step, coordinates, a95)
    );

  });

  Object.values(specimensortObject).forEach(function(specimen) {
    specimens.push(specimen);
  });

}

function convertAgico(P1, P2, P3, P4, coreAzimuth, coreDip, beddingStrike, beddingDip) {

  /*
   * function convertAgico
   * Converts AGICO orientation parameters to paleomagnetism.org parameters.
   *
   * P1 P2 P3 P4
   * 12 00 12 90 
   * P1 means arrow is measured point to inside core (is fine)
   * P2 0 Means dip of frontal side is measured (i.e. hade) (90 when horizontal)
   * P3 Means measured in field (is fine)
   * P4 90 means strike (RHR) and dip are measured.. same convention
   */

  if(P1 !== 12) {
    throw("P1 parameter " + P1 + " not supported. Only the value {12} is supported.");
  }

  // Is measuring 
  if(P2 === 0) {
    coreDip = 90 - coreDip
  } else if(P2 === 90) {
    coreDip = coreDip;
  } else {
    throw("P2 parameter not supported. Only the values {0, 90} are supported.");
  }

  if(P3 !== 12) {
    throw("P3 parameter " + P3 + " not supported. Only the value {12} is supported.");
  }

  // P4 90 means RHR.. otherwise dip direction so take - 90
  if(P4 === 0) {
    beddingStrike = beddingStrike - 90;	
  } else if(P4 === 90) {
    beddingStrike = beddingStrike;
  } else {
    throw("P4 parameter not supported. Only the values {0, 90} are supported.");
  }

  return {
    "coreAzimuth": coreAzimuth,
    "coreDip": coreDip,
    "beddingStrike": beddingStrike,
    "beddingDip": beddingDip
  }

}

function importRS3(file) {

  /*
   * Function importRS3
   * Import function for Univeristy of Oslo (RS3 file)
   */

  // Remove top header
  var lines = file.data.split(LINE_REGEXP).slice(1).filter(Boolean);

  var header = lines[0];

  // Sample name
  var sampleName = header.slice(0, 8).trim();

  // Try to determine the demagnetization type
  var demagnetizationText = lines[1].slice(4, 11);
  var demagnetizationType = demagnetizationText.includes("C") ? "thermal" : "alternating";

  // Extract latitude, longitude
  var latitude = Number(header.slice(21, 25).trim()) || null;
  var longitude = Number(header.slice(31, 35).trim()) || null;

  // Orientation parameters
  let P1 = Number(header.slice(110, 112));
  let P2 = Number(header.slice(113, 115));
  let P3 = Number(header.slice(116, 118));
  let P4 = Number(header.slice(119, 121));

  // Core parameters (dip = hade)
  var coreAzimuth = Number(header.slice(74, 77).trim())
  var coreDip = Number(header.slice(79, 82).trim());

  // Bedding parameters
  var beddingStrike = Number(header.slice(86, 90).trim());
  var beddingDip = Number(header.slice(92, 95).trim());
  var orientations = convertAgico(P1, P2, P3, P4, coreAzimuth, coreDip, beddingStrike, beddingDip);

  // Go over each demagnetization step
  var steps = lines.slice(2).map(function(line) {

    var step = line.slice(3, 6).trim();

    // Intensity is in A/m
    var intensity = 1E6 * Number(line.slice(15, 27));
    var declination = Number(line.slice(28, 33));
    var inclination = Number(line.slice(34, 39));
    var a95 = Number(line.slice(77, 80))
    var coordinates = new Direction(declination, inclination, intensity).toCartesian();

    return new Measurement(step, coordinates, a95);

  });

  // Add the data to the application
  specimens.push({
    "demagnetizationType": demagnetizationType, 
    "coordinates": "specimen",
    "format": "RS3",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": longitude,
    "latitude": latitude,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": 1, //rs3 doesn't have volume, but we need volume in order to convert to other formats so we use 1 as a dummy volume
    "beddingStrike": orientations.beddingStrike,
    "beddingDip": orientations.beddingDip,
    "coreAzimuth": orientations.coreAzimuth,
    "coreDip": orientations.coreDip,
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importPaleoMac(file) {

  /*
   * Function importPaleoMac
   * Import parser for the PaleoMac format
   */

  // Get lines in the file
  var lines = file.data.split(LINE_REGEXP).slice(1).filter(Boolean).filter(x => x.length > 1);

  // The line container all the header information
  var header = lines[0];
  var sampleName = header.slice(0, 9).trim();

  var coreAzimuth = Number(header.slice(12, 17));
  var sampleVolume = Number(header.slice(52, 59));

  // core hade is measured, we use the plunge (90 - hade)
  var coreDip = 90 - Number(header.slice(22, 27));
  var beddingStrike = Number(header.slice(32, 37));
  var beddingDip = Number(header.slice(42, 47));

  // Skip first two and last line
  var steps = lines.slice(2).filter(function(line) {

    // Skip empty intensities..
    return Number(line.slice(36, 44)) !== 0;

  }).map(function(line) {

    // Get the measurement parameters
    var step = line.slice(0, 5).trim();
    var x = 1E6 * Number(line.slice(5, 14)) / sampleVolume;
    var y = 1E6 * Number(line.slice(15, 25)) / sampleVolume;
    var z = 1E6 * Number(line.slice(25, 34)) / sampleVolume;

    var a95 = Number(line.slice(69, 73));

    var coordinates = new Coordinates(x, y, z);

    return new Measurement(step, coordinates, a95);

  });

  // Add the data to the application
  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "PALEOMAC",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": 1E6 * sampleVolume,
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importOxford(file) {

  /*
   * Function importOxford
   * Parses files from the Oxford format
   */

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var parsedData = new Array();
 
  // Get specimen metadata from the first second line
  var parameters = lines[2].split(/[\t]+/);

  var coreAzimuth = Number(parameters[13]);
  var coreDip = Number(parameters[14]);
  
  var beddingStrike = (Number(parameters[15]) + 270) % 360;
  var beddingDip = Number(parameters[16]);
  
  var sampleName = parameters[0];
  var sampleVolume = Math.abs(Number(parameters[18]));

  // Determine what column to use
  // Assume anything with 'Thermal' is TH, and 'Degauss' is AF.
  if(/Thermal/.test(parameters[2])) {
    var stepIndex = 4;
    var demagnetizationType = "thermal";
  } else if(/Degauss/.test(parameters[2])) {
    var stepIndex = 3;
    var demagnetizationType = "alternating";
  } else {
    throw(new Exception("Could not determine type of demagnetization."));
  }
  
  var steps = lines.slice(1).map(function(line) {
	
    // Oxford is delimted by tabs
    var parameters = line.split(/[\t]+/);
    
    var intensity = 1E6 * Number(parameters[6]) / sampleVolume;
    var dec = Number(parameters[11]);
    var inc = Number(parameters[12]);

    var coordinates = new Direction(dec, inc, intensity).toCartesian();

    return new Measurement(parameters[stepIndex], coordinates, null);

  });
 
  // Add the data to the application
  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "OXFORD",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": Number(sampleVolume),
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });
    
}

function importAnglia(file) {


  /*
   * Function importAnglia
   * Might be the same as NGU format (see below)
   */

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var parsedData = new Array();
  var parameters = lines[0].split(/[,\s\t]+/);
  var sampleName = parameters[0];

  // Different convention for core orientation than Utrecht
  var coreAzimuth = Number(parameters[1]);
  var coreDip = Number(parameters[2]);
  var sampleVolume = Number(parameters[5]);

  // Bedding strike needs to be decreased by 90 for input convention
  var beddingStrike = (Number(parameters[3]) + 270) % 360;
  var beddingDip = Number(parameters[4]);
  var info = parameters[5];

  for(var i = 1; i < lines.length; i++) {

    // Reduce empty lines
    var parameters = lines[i].split(/[,\s\t]+/);
    parameters = parameters.filter(function(x) {
      return x !== "";
    });

    // Get Cartesian coordinates for specimen coordinates (intensities in mA -> bring to μA)
    var intensity = 1E3 * Number(parameters[1]);
    var dec = Number(parameters[5]);
    var inc = Number(parameters[6]);

    var coordinates = new Direction(dec, inc, intensity).toCartesian();
    // Have to flip x coordinates. Old data format.. different convention?
    coordinates = new Coordinates(-coordinates.x, coordinates.y, coordinates.z);
    parsedData.push(new Measurement(parameters[0], coordinates, Number(parameters[4])));

  }

  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "ANGLIA",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": parsedData,
    "name": sampleName,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "sample": sampleName,
    "volume": sampleVolume,
    "lithology": null,
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importNGU(file) {

  /*
   * Function importNGU
   * Parser for the NGU format
   */

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var parsedData = new Array();

  for(var i = 0; i < lines.length; i++) {

    // Reduce empty lines
    var parameters = lines[i].split(/[,\s\t]+/);
    parameters = parameters.filter(function(x) {
      return x !== "";
    });

    // Get the header
    if(i === 0) {

      var sampleName = parameters[0];

      // Different convention for core orientation than Utrecht
      var coreAzimuth = Number(parameters[1]);
      var coreDip = 90 - Number(parameters[2]);

      // Bedding strike needs to be decreased by 90 for input convention
      var beddingStrike = (Number(parameters[3]) + 270) % 360;
      var beddingDip = Number(parameters[4]);
      var sampleVolume = Number(parameters[5]);
      var info = parameters[6];

    } else {

      // Get Cartesian coordinates for specimen coordinates (intensities in mA -> bring to μA)
      var intensity = 1E3 * Number(parameters[1]);
      var dec = Number(parameters[2]);
      var inc = Number(parameters[3]);

      var coordinates = new Direction(dec, inc, intensity).toCartesian();

      parsedData.push(new Measurement(parameters[0], coordinates, Number(parameters[4])));

    }
  }

  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "NGU",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": parsedData,
    "name": sampleName,
    "volume": sampleVolume,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "sample": sampleName,
    "lithology": null,
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importCenieh(file) {

  /*
   * Function importCenieh
   * Imports files from the Cenieh format (no core, bedding parameters available)
   */
  
  // Cenieh samples need to be sorted
  var ceniehspecimens = new Object();

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
 
  // Skip the header
  lines.slice(1).forEach(function(line) {

    var parameters = line.split(/\s+/);
    var level = parameters[13];

    // Add the level to the sample name
    var sampleName = parameters[0] + "." + level;

    // Add a sample to the has map
    if(!ceniehspecimens.hasOwnProperty(sampleName)) {

      ceniehspecimens[sampleName] = {
        "demagnetizationType": null,
        "coordinates": "specimen",
        "format": "CENIEH",
        "version": __VERSION__,
        "created": new Date().toISOString(),
        "steps": new Array(),
        "name": sampleName,
        "volume": 10.0,
        "longitude": null,
        "latitude": null,
        "age": null,
        "ageMin": null,
        "ageMax": null,
        "lithology": null,
        "sample": sampleName,
        "beddingStrike": 270,
        "beddingDip": 0,
        "coreAzimuth": 0,
        "coreDip": 90,
        "interpretations": new Array(),
		"originalFile": file.name
      }

    }

    // Extract the measurement parameters
    var step = parameters[1];
    var intensity = Number(parameters[2]);	
    var declination = Number(parameters[3]);
    var inclination = Number(parameters[4]);
	
    var cartesianCoordinates = new Direction(declination, inclination, intensity * 1E6).toCartesian();
	
    ceniehspecimens[sampleName].steps.push(new Measurement(step, cartesianCoordinates, null));
	
  });

  // Add all specimens in the hashmap to the application
  Object.keys(ceniehspecimens).forEach(function(specimen) {
    specimens.push(ceniehspecimens[specimen]);
  });

}

function importCeniehRegular(file) {

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);

  var parsedData = new Array();
  var rotatedVectors = new Array();
  var rotatedTectonicVectors = new Array();
  let demagnetizationType = lines[0].split("\t")[1].includes("AF") ? "alternating" : "thermal";

  for(var i = 1; i < lines.length; i++) {

    var parameters = lines[i].split(/[\t\s]+/);
    var sampleName = parameters[0];
    var step = parameters[1];
    var intensity = Number(parameters[2]);
    var dec = Number(parameters[3]);
    var inc = Number(parameters[4]);
    rotatedVectors.push({"dec": Number(parameters[5]), "inc": Number(parameters[6])});
    rotatedTectonicVectors.push({"dec": Number(parameters[22]), "inc": Number(parameters[23])});

    // Given intensity is in emu/cc (1E3 A/m)
    var cartesianCoordinates = new Direction(dec, inc, intensity / 1E-9).toCartesian();

    parsedData.push(new Measurement(step, cartesianCoordinates, null));

  }

  var beddingString = prompt("Sample " + sampleName + " - please enter: core azimuth,core dip,bedding strike,bedding dip (e.g. 121,24,0,0)");

  var coreAzimuth = Number(beddingString.split(",")[0]);
  var coreDip = Number(beddingString.split(",")[1]);
  var beddingStrike = Number(beddingString.split(",")[2]);
  var beddingDip = Number(beddingString.split(",")[3]);
 
  if(beddingString.split(",").length !== 4) {
    throw("Not enough parameters!");
  }

  // The input format has the rotated vectors
  // We check if the user input core azi & dip match what is expected
  var b = parsedData.map(function(x) {
    return new Coordinates(x.x, x.y, x.z);
  }).map(function(direction) {
    return direction.rotateTo(coreAzimuth, coreDip).toVector(Direction);
  });

  // Check and raise if discrepancy: defer with settimeout to prevent being overwritten
  for(var i = 0; i < rotatedVectors.length; i++) {
    if(Math.round(b[i].dec) !== Math.round(rotatedVectors[i].dec) || Math.round(b[i].inc) !== Math.round(rotatedVectors[i].inc)) {
      setTimeout(function() {
        let error = "Found: <b>" + Math.round(b[i].dec) + ", " + Math.round(b[i].inc) + "</b> while expecting: <b>" + Math.round(rotatedVectors[i].dec) + ", " + Math.round(rotatedVectors[i].inc) + "</b>!";
        notify("warning", "Core parameters inconsistent for Cenieh Regular import. Continue on own risk! <br> Details: " + error);
      });
      break;
    }
  }

  // Make sure to check tectonic as well
  var c = parsedData.map(function(x) {
    return new Coordinates(x.x, x.y, x.z);
  }).map(function(direction) {
    return direction.rotateTo(coreAzimuth, coreDip).correctBedding(beddingStrike, beddingDip).toVector(Direction);
  });

  // Check and raise if discrepancy: defer with settimeout to prevent being overwritten
  for(var i = 0; i < rotatedTectonicVectors.length; i++) {
    if(Math.round(c[i].dec) !== Math.round(rotatedTectonicVectors[i].dec) || Math.round(c[i].inc) !== Math.round(rotatedTectonicVectors[i].inc)) {
      setTimeout(function() {
        let error = "Found: <b>" + Math.round(c[i].dec) + ", " + Math.round(c[i].inc) + "</b> while expecting: <b>" + Math.round(rotatedTectonicVectors[i].dec) + ", " + Math.round(rotatedTectonicVectors[i].inc) + "</b>!";
        notify("warning", "Bedding parameters inconsistent for Cenieh Regular import. Continue on own risk! <br> Details: " + error);
      });
      break;
    }
  }

  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "CENIEHREG",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": parsedData,
    "name": sampleName,
    "volume": 10.0, // 10cc @ Mark Sier,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importMunich(file) {

  /*
   * Function importMunich
   * Imports file to the Munich format
   */

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var parsedData = new Array();

  for(var i = 0; i < lines.length; i++) {
			
    // Reduce empty lines
    var parameters = lines[i].split(/[,\s\t]+/);
    parameters = parameters.filter(function(x) {
      return x !== "";
    });
			
    // Get the header
    if(i === 0) {
		
      var sampleName = parameters[0].trim();
				
      // Different convention for core orientation than Utrecht
      // Munich measures the hade angle
      var coreAzimuth = Number(parameters[1]);
      var coreDip = 90 - Number(parameters[2]);
				
      // Bedding strike needs to be decreased by 90 for input convention
      var beddingStrike = (Number(parameters[3]) + 270) % 360;

      var beddingDip = Number(parameters[4]);
      var info = parameters[5];

    } else {

      // Get Cartesian coordinates for specimen coordinates (intensities in mA -> bring to μA)
      var dec = Number(parameters[3]);
      var inc = Number(parameters[4]);
      var intensity = Number(parameters[1]) * 1E3;
      
      var coordinates = new Direction(dec, inc, intensity).toCartesian();

      parsedData.push(new Measurement(parameters[0], coordinates, Number(parameters[2])));

    }

  }

  var demagnetizationType = null;

  // Probably thermal
  if(Number(parsedData[parsedData.length - 1].step) > 300) {
    demagnetizationType = "thermal";    
  }

  // Probably AF (mT)
  if(Number(parsedData[parsedData.length - 1].step) < 200) {
    demagnetizationType = "alternating";
  }
	
  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "MUNICH",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": parsedData,
    "name": sampleName,
    "volume": 10.0,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importBCN2G(file) {

  /*
   * Function importBCN2G
   * Imports binary BCN2G format (Barcelona & PGL Beijing)
   */

  // Split by start/end characters
  var lines = file.data.split(/[\u0002\u0003]/).slice(1);

  // Read at byte positions
  var sampleName = lines[2].slice(5, 12).replace(/\0/g, "");
  var sampleVolume = Number(lines[2].slice(14, 16));

  // Core and bedding parameters
  var coreAzimuth = Number(lines[2].slice(101, 104).replace(/\0/g, ""));
  var coreDip = Number(lines[2].slice(106,108).replace(/\0/g, ""));
  var beddingStrike = (Number(lines[2].slice(110, 113).replace(/\0/g, "")) + 270) % 360;
  var beddingDip = Number(lines[2].slice(115, 117).replace(/\0/g, ""));

  // This value indicates the declination correction that needs to be applied
  var declinationCorrection = Number(lines[2].slice(132, 136).replace(/\0/, ""))

  // Add declination correction (magnetic) to the sample azimuth (confirm with Elizabeth)
  if(declinationCorrection) {
    coreAzimuth += declinationCorrection;
  }

  // Overturned bit flag is set: subtract 180 from the dip
  if(lines[2].charCodeAt(119) === 1) {
    beddingDip = beddingDip - 180;
  }

  // For each demagnetization step
  var steps = lines.slice(3).map(function(line) {

    // Each parameter is delimited by at least one NULL byte
    var parameters = line.split(/\u0000+/);

    // Something wrong with a broken line? See #72
    if(parameters.length < 25) {
      return null;
    }

    // Intensity is in emu/cm^3 (1000 A/m)
    var step = parameters[3];
    var dec = Number(parameters[4]);
    var inc = Number(parameters[5]);
    var intensity = 1E9 * Number(parameters[11]);

    var coordinates = new Direction(dec, inc, intensity).toCartesian();

    return new Measurement(step, coordinates, null);

  }).filter(x => x !== null);

  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "BCN2G",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": Number(sampleVolume),
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array()
  });

}

function importLDGO(file) {

  let collector = {}
  var lines = file.data.split(LINE_REGEXP).filter(Boolean);

  lines.slice(1).forEach(function(line) {

    let parameters = line.trim().split("\t");
    let sampleName = parameters[0];
    let step = parameters[1];
    let dec = Number(parameters[2]);
    let inc = Number(parameters[3]);
    let intensity = 1E6 * Number(parameters[4]); // A/m to uA/m
    let coreAzimuth = Number(parameters[5]);
    let coreDip = 90 - Number(parameters[6]); // We use dip not hade
    let beddingStrike = (Number(parameters[7]) + 270) % 360;
    let beddingDip = Number(parameters[8]);
    let sampleVolume = Number(parameters[9]);
    let coordinates = new Direction(dec, inc, intensity).toCartesian();

    if(!collector.hasOwnProperty(sampleName)) {
      collector[sampleName] = {
        "demagnetizationType": step.includes("C") ? "thermal": "alternating",
        "coordinates": "specimen",
        "format": "LDGO",
        "version": __VERSION__,
        "created": new Date().toISOString(),
        "steps": new Array(),
        "longitude": null,
        "latitude": null,
        "age": null,
        "ageMin": null,
        "ageMax": null,
        "lithology": null,
        "sample": sampleName,
        "name": sampleName,
        "volume": Number(sampleVolume),
        "beddingStrike": Number(beddingStrike),
        "beddingDip": Number(beddingDip),
        "coreAzimuth": Number(coreAzimuth),
        "coreDip": Number(coreDip),
        "interpretations": new Array(),
		"originalFile": file.name
      }
    }

    collector[sampleName].steps.push(new Measurement(step, coordinates, null))

  });

  Object.values(collector).forEach(function(obj) {
    specimens.push(obj);
  });

}

function importCaltech(file) {
  // normalize \r-only (old Mac) and \r\n (Windows) line endings to \n
  var normalized = file.data.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  var lines = normalized.split(LINE_REGEXP).filter(Boolean);

  var sampleName = lines[0].trim();
  var coreParameters = lines[1].split(/\s+/).filter(Boolean);

  // OLVP has an extra leading token (e.g. "0") before the 5 core params.
  // If we get 6 tokens instead of 5, shift the array by 1 before reading.
  var paramOffset = coreParameters.length >= 6 ? 1 : 0;

  var coreAzimuth = (Number(lines[1].slice(8, 13).trim()) + 270) % 360;
  var coreDip = 90 - Number(lines[1].slice(14, 19).trim());
  var beddingStrike = Number(lines[1].slice(20, 25).trim());
  var beddingDip = Number(lines[1].slice(26, 32).trim());
  var sampleVolume = Number(lines[1].slice(33, 38).trim());

  if(isNaN(coreAzimuth) || isNaN(coreDip) || isNaN(beddingStrike) || isNaN(beddingDip) || isNaN(sampleVolume)) {
    coreAzimuth = (Number(coreParameters[0 + paramOffset].trim()) + 270) % 360;
    coreDip = 90 - Number(coreParameters[1 + paramOffset].trim());
    beddingStrike = Number(coreParameters[2 + paramOffset].trim());
    beddingDip = Number(coreParameters[3 + paramOffset].trim());
    sampleVolume = Number(coreParameters[4 + paramOffset].trim());
  }

  var line;
  var steps = new Array();
  for(var i = 2; i < lines.length; i++) {
    line = lines[i];
    var stepType = line.slice(0, 2);

    // Normalise "NRM" label to "0" so it is treated as the NRM step,
    // consistent with how Caltech files encode it (blank → "0").
    var stepRaw = line.slice(0, 6).trim();
    var step = (stepRaw === "" || stepRaw === "NRM") ? "0" : stepRaw;

    var dec = Number(line.slice(46, 51));
    var inc = Number(line.slice(52, 57));
    var intensity = 1E9 * Number(line.slice(31, 39));
    var a95 = Number(line.slice(40, 45));
    var info = line.slice(85, 113).trim();
    let GDec = Number(line.slice(7, 12).trim());
    let GInc = Number(line.slice(13, 18).trim());
    var coordinates = new Direction(dec, inc, intensity).toCartesian();
    var GDirection = coordinates.rotateTo(coreAzimuth, coreDip).toVector(Direction);

    if(Math.abs(GDec - GDirection.dec) > 1 || Math.abs(GInc - GDirection.inc) > 1) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in geographic vector component. Check results carefully!")
      }, 0);
    }

    var TDec = Number(line.slice(19, 24).trim());
    var TInc = Number(line.slice(25, 30).trim());
    var TDirection = coordinates.rotateTo(coreAzimuth, coreDip).correctBedding(beddingStrike, beddingDip).toVector(Direction);
    if(Math.abs(TDec - TDirection.dec) > 1 || Math.abs(TInc - TDirection.inc) > 1) {
      setTimeout(function() {
        notify("warning", "Inconsistency detected in tectonic vector component. Check results carefully!")
      }, 0);
    }

    // Accept "TT" (thermal) step type in addition to "AF".
    steps.push(new Measurement(step, coordinates, a95));
  }

  specimens.push({
    "demagnetizationType": null,
    "coordinates": "specimen",
    "format": "CALTECH",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": Number(sampleVolume),
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array()
  });
}

function importApplicationSaveOld(file) {

  /*
   * Function importApplicationSaveOld
   * Best effort backwards compatibility with old.paleomagnetism.org
   * Some information may be lost in the translation and files imported need to be reviewed
   */

  var json = JSON.parse(file.data);

  // Interpretations that cannot be re-made from their steps
  var droppedFits = new Array();

  // Go over each sample
  json.forEach(function(specimen) {

    // Block this: it means the data is incompatible and needs to be patched
    if(specimen.patch !== 1.1) {
      throw(new Exception("This file contains incompatible specimens. Run this file through the <a href='https://jollyfant.github.io/Paleomagnetism.org/Paleomagnetism.org/'>old application</a>."));
    }

    // Declination correction BCN2G was stored as property.. just add it to the core azimuth now
    if(specimen.declinationCorrection) {
      specimen.coreAzi += specimen.declinationCorrection;
    }

    // Get the steps from the specimen (hidden steps are marked "visible": false by the converter's export)
    var steps = specimen.data.map(function(step) {
      var measurement = new Measurement(step.step, new Coordinates(step.x, step.y, step.z), Number(step.a95));
      if(step.visible === false) measurement.visible = false;
      return measurement;
    });

    // Create the sample object
    var sample = {
      "demagnetizationType": null,
      "coordinates": "specimen",
      "format": "PMAGORG",
      "version": __VERSION__,
      "created": specimen.exported,
      "steps": steps,
      "level": null,
      "longitude": null,
      "latitude": null,
      "age": null,
      "ageMin": null,
      "ageMax": null,
      "lithology": null,
      "sample": specimen.name,
      "name": specimen.name,
      "volume": specimen.volume,
      "beddingStrike": Number(specimen.bedStrike),
      "beddingDip": Number(specimen.bedDip),
      "coreAzimuth": Number(specimen.coreAzi),
      "coreDip": Number(specimen.coreDip),
      "interpretations": new Array(),
	  "originalFile": file.name
    }

    // Try re-doing all the interpretations
    specimen.GEO.forEach(function(interpretation) {

      // Very old versions have no steps
      if(!Array.isArray(sample.steps) || !Array.isArray(interpretation.steps)) {
        return;
      }

      // The interpretation includes a list of used steps (labels, compared as text)
      var stepLabels = interpretation.steps.map(x => String(x).trim());
      var selectedSteps = sample.steps.filter(step => step.visible && stepLabels.includes(step.step));

      if(selectedSteps.length < 2) {
        droppedFits.push(specimen.name);
        return;
      }

      // Map the interpretation type (dir === TAU1, gc === TAU3)
      var type;
      if(interpretation.type.toLowerCase() === "dir") {
        type = "TAU1";
      } else if(interpretation.type.toLowerCase() === "gc") {
        type = "TAU3";
      } else {
        throw(new Exception("Could not determine the type of the PCA."));
      }

      // Re-do the interpretation (js/pca.js): no steps are left selected
      sample.interpretations.push(makeComponent(sample, selectedSteps, {"type": type, "anchored": Boolean(interpretation.forced), "group": "ChRM"}));

    });

    specimens.push(sample);

  });

  // Shown after the page's own message on the import (a notification replaces the previous one)
  if(droppedFits.length > 0) {
    setTimeout(function() {
      notify("warning", "<b>" + file.name + "</b>: " + droppedFits.length + " interpretation(s) have fewer than two of their steps among the measurements and are left out: " + droppedFits.slice(0, 5).join(", ") + (droppedFits.length > 5 ? ", ..." : "") + ".");
    }, 0);
  }

}

function importApplicationSave(file) {

  /*
   * Function importApplicationSave
   * Imports a save from the application itself
   */

  var json = JSON.parse(file.data);

  // Add all specimens
  json.specimens.forEach(function(specimen) {
    specimens.push(specimen);
  });

}

function importUtrecht(file) {

  /*
   * Function importUtrecht
   * Treats buffer as being Utrecht Format
   */

  function inferDemagnetizationType(filename) {

    /*
     * Function importUtrecht::inferDemagnetizationType
     * Attempts to cleverly infer the demagnetization type from the file extension
     */

    var extension = filename.split(".").pop().toUpperCase();

    switch(extension) {
      case "TH":
        return "thermal";
      case "AF":
        return "alternating";
      default:
        return null;
    }

  }

  // Split by 9999 (Utecht specimen delimiter)
  var blocks = file.data.split(/\r?\n9999\s*\r?\n/);

  if(blocks.length === 1 || blocks[blocks.length - 1].trim().replace(/"/g,"") !== "END") {
    throw(new Exception("Invalid Utrecht format."));
  }

  var demagnetizationType = inferDemagnetizationType(file.name);

  // We can skip the latest block
  blocks.slice(0, -1).forEach(function(specimen, i) {

    // Slice the file header information
    if(i === 0) { 
      var blockLines = specimen.split(/\r?\n/).slice(1);
    } else {
      var blockLines = specimen.split(/\r?\n/).slice(0);
    }

    var header = blockLines.shift();

    // Extract the header parameters
    var [sampleName, _, coreAzimuth, coreDip, sampleVolume, beddingStrike, beddingDip] = header.split(/,[\s]*/);
    sampleVolume = Number(sampleVolume);
    sampleName = sampleName.replace(/"/g, "");

    var steps = new Array();
    
    // Get the actual demagnetization data
    blockLines.forEach(function(measurement) {

      var [step, a, b, c, error, _, _] = measurement.split(/,[\s]*/);

      // Step is in pico Am^2 .. divide by sample volume to get uAm/m!
      a = Number(a) / sampleVolume;
      b = Number(b) / sampleVolume;
      c = Number(c) / sampleVolume;

      var coordinates = {x: -b, y: c, z: -a};

      steps.push({
        step: step,
        x: coordinates.x,
        y: coordinates.y,
        z: coordinates.z,
        error: Number(error) || null,
        visible: true,
        selected: false
      });
    });

    specimens.push({
      "demagnetizationType": demagnetizationType,
      "coordinates": "specimen",
      "format": "UTRECHT",
      "version": __VERSION__,
      "created": new Date().toISOString(),
      "steps": steps,
      "level": null,
      "longitude": null,
      "latitude": null,
      "age": null,
      "ageMin": null,
      "ageMax": null,
      "lithology": null,
      "sample": sampleName,
      "name": sampleName,
      "volume": Number(sampleVolume),
      "beddingStrike": Number(beddingStrike),
      "beddingDip": Number(beddingDip),
      "coreAzimuth": Number(coreAzimuth),
      "coreDip": Number(coreDip),
      "interpretations": new Array(),
	  "originalFile": file.name
    });
  });
}

function importHelsinki(file) {

  /*
   * Function importHelsinki
   * Imports demagnetization data in the Helsinki format (plain-text csv)
   */

  var lines = file.data.split(LINE_REGEXP);
  // Get some header metadata
  var sampleName = lines[5].split(";")[1]
  var coreAzimuth = Number(lines[5].split(";")[7])
  var coreDip = Number(lines[6].split(";")[7])
  var sampleVolume = Number(lines[7].split(";")[2]);
  var demagnetizationType = lines[7].split(";")[7];

  // Bedding is not included: always set to 0, 0
  var beddingStrike = 0;
  var beddingDip = 0;

  var steps = new Array();

  // Skip the header (12 lines)
  lines.slice(12).forEach(function(line) {

    var parameters = line.split(";");

    if(parameters.length !== 24) {
      return;
    }

    var step = parameters[1];

    // Take mA/m and set to microamps (multiply by 1E3)
    var x = Number(parameters[13]) * 1E3;
    var y = Number(parameters[14]) * 1E3;
    var z = Number(parameters[15]) * 1E3;

    var coordinates = new Coordinates(x, y, z);
    steps.push(new Measurement(step, coordinates, null));

  });

  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "HELSINKI",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": Number(sampleVolume),
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}

function importHelsinkiBlock(file) {

  /*
   * Function importHelsinki
   * Imports demagnetization data in the Helsinki format (plain-text csv)
   */

  var lines = file.data.split(LINE_REGEXP);

  // Get some header metadata
  var sampleName = lines[5].split(";")[1]
  // Strike not azimuth
  var coreAzimuth = (Number(lines[5].split(";")[7]) - 90).toFixed(1);
  // 90 is vertical, 0 is horizontal (other convention)
  var coreDip = 90 - Number(lines[6].split(";")[7]);
  var sampleVolume = Number(lines[7].split(";")[2]); 
  var demagnetizationType = lines[7].split(";")[7];

  // Bedding is not included: always set to 0, 0
  var beddingStrike = 0;
  var beddingDip = 0;

  var steps = new Array();

  // Skip the header (12 lines)
  lines.slice(12).forEach(function(line) {

    var parameters = line.split(";");

    if(parameters.length !== 24) {
      return;
    }

    var step = parameters[1];

    let dec = Number(parameters[5])
    let inc = Number(parameters[6])

    // Take mA/m and set to microamps (multiply by 1E3)
    var y = Number(parameters[13]) * 1E3;
    var x = -Number(parameters[14]) * 1E3;
    var z = Number(parameters[15]) * 1E3;

    var coordinates = new Coordinates(x, y, z);
    steps.push(new Measurement(step, coordinates, null));

  });

  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "HELSINKI",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": Number(sampleVolume),
    "beddingStrike": Number(beddingStrike),
    "beddingDip": Number(beddingDip),
    "coreAzimuth": Number(coreAzimuth),
    "coreDip": Number(coreDip),
    "interpretations": new Array(),
	"originalFile": file.name
  });

}
function importSouthampton(file) {

   /*
   * Function importSouthampton
   * Parses files from the Southampton format
   */

  var lines = file.data.split(LINE_REGEXP).filter(Boolean);
  var parsedData = new Array();
 
  // Get specimen metadata from the first second line
  var parameters = lines[2].split(/[\t]+/);
	
  var coreAzimuth = Number(parameters[14]);
  var coreDip = Number(parameters[15]);
  
  var beddingStrike = (Number(parameters[16]) + 270) % 360;
  var beddingDip = Number(parameters[17]);
  
  var sampleName = parameters[0];
  var sampleVolume = Math.abs(Number(parameters[5]));

  // Determine what column to use
  // Assume anything with 'Thermal' is TH, and 'Degauss' is AF.
  if(/Thermal/.test(parameters[59])) {
    var stepIndex = 66;
    var demagnetizationType = "thermal";
  } else if(/Degauss/.test(parameters[59])) {
    var stepIndex = 62;
    var demagnetizationType = "alternating";
  } else {
    throw(new Exception("Could not determine type of demagnetization."));
  }
  
  var steps = lines.slice(1).map(function(line) {
	
    // Southampton is delimted by tabs
    var parameters = line.split(/[\t]+/);
    
    var intensity = 1E6 * Number(parameters[13]) / sampleVolume;
    var dec = Number(parameters[10]);
    var inc = Number(parameters[7]);

    var coordinates = new Direction(dec, inc, intensity).toCartesian();

    return new Measurement(parameters[stepIndex], coordinates, null);

  });
  specimens.push({
    "demagnetizationType": demagnetizationType,
    "coordinates": "specimen",
    "format": "SOUTHAMPTON",
    "version": __VERSION__,
    "created": new Date().toISOString(),
    "steps": steps,
    "level": null,
    "longitude": null,
    "latitude": null,
    "age": null,
    "ageMin": null,
    "ageMax": null,
    "lithology": null,
    "sample": sampleName,
    "name": sampleName,
    "volume": sampleVolume,
    "beddingStrike": beddingStrike,
    "beddingDip": beddingDip,
    "coreAzimuth": coreAzimuth,
    "coreDip": coreDip,
    "interpretations": []
  });

}

function importCryoThing(sitFile, meaFile) {
  /*
   * Function importCryoThing
   * Imports CryoMag / CryoThing format.
   *
   * Requires two files:
   *   sitFile  - the .sit file (specimen metadata: orientation, volume, bedding, etc.)
   *   meaFile  - the .mea file (measurements, linked to .sit by specimen index number)
   *
   * .sit column layout (fixed-width / whitespace-delimited):
   *   specimenName  index  coreAzimuth  coreDip(hade)  beddingTrend  beddingPlunge  volume  mass  level  magnetismType  susceptibility  comment
   *
   * Note: coreDip in the .sit is stored as *hade* (90° - dip from vertical),
   * so we convert: coreDip = 90 - hade.
   *
   * .mea column layout (whitespace-delimited):
   *   index  step  unit  x  y  z  stdX  stdY  stdZ  nMeas  [orientation]  comment  date  time  user(last col)
   *
   * Moments (x, y, z) are in Am² (typically ~1e-9 to 1e-8).
   * We convert to µA/m by dividing by volume (in cm³ = volume * 1e-6 m³):
   *   intensity [µA/m] = moment [Am²] / volume [m³] * 1e6
   *   => intensity = moment / (volume_cm3 * 1e-6) * 1e6 = moment / volume_cm3
   *
   * Coordinate mapping from CryoMag (instrument) to internal Cartesian:
   *   The CryoMag X axis points along the specimen axis (into the magnetometer),
   *   Y is horizontal, Z is up. Following the Utrecht convention used elsewhere:
   *   internal x = -y_cryo, internal y = z_cryo, internal z = -x_cryo
   */

  // ── Parse .sit file ──────────────────────────────────────────────────────────
  var sitSpecimens = {};

  sitFile.data.split(/\r?\n/).forEach(function(line) {
    line = line.trim();
    if(!line) return;

    // Columns are whitespace-delimited; specimen name may contain hyphens but no spaces.
    var parts = line.split(/\s+/);
    if(parts.length < 6) return;

    var specimenName  = parts[0];
    var index         = parseInt(parts[1]);
    var coreAzimuth   = Number(parts[2]);
    var hade          = Number(parts[3]);   // hade = 90 - dip
    var coreDip       = 90 - hade;
    var beddingTrend  = Number(parts[4]);   // trend of down-dip vector
    var beddingPlunge = Number(parts[5]);   // plunge of down-dip vector
    // beddingStrike = trend of down-dip - 90 (right-hand rule)
    var beddingStrike = beddingTrend - 90;
    var beddingDip    = beddingPlunge;
    var volume        = Number(parts[6]) || 10.0;  // cm³; default 10 cc
    // parts[7] = mass, parts[8] = level, parts[9] = magnetism type
    var level         = Number(parts[8]) || null;
    if(isNaN(level)) level = null;

    if(isNaN(index)) return;

    sitSpecimens[index] = {
      "demagnetizationType": null,
      "coordinates": "specimen",
      "format": "CRYOTHING",
      "version": __VERSION__,
      "created": new Date().toISOString(),
      "steps": [],
      "level": level,
      "longitude": null,
      "latitude": null,
      "age": null,
      "ageMin": null,
      "ageMax": null,
      "lithology": null,
      "sample": specimenName,
      "name": specimenName,
      "volume": volume,                   // cm³
      "volumeAssumed": !(Number(parts[6]) > 0), // moments were divided by the default volume
      "beddingStrike": beddingStrike,
      "beddingDip": beddingDip,
      "coreAzimuth": coreAzimuth,
      "coreDip": coreDip,
      "interpretations": []
    };
  });

  // ── Parse .mea file ──────────────────────────────────────────────────────────
  meaFile.data.split(/\r?\n/).forEach(function(line) {
    line = line.trim();
    if(!line) return;

    var parts = line.split(/\s+/);
    // Minimum: index, step, unit, x, y, z  (6 fields; unit may be empty col)
    if(parts.length < 6) return;

    var index = parseInt(parts[0]);
    if(isNaN(index) || !sitSpecimens.hasOwnProperty(index)) return;

    var specimen = sitSpecimens[index];

    var stepRaw = parts[1];  // e.g. "NRM", "2.5", "10", "100"
    var unit    = parts[2];  // "mT", "C", or "" (blank for NRM with no applied field)

    // Determine demagnetization type from unit
    var demagnetizationType;
    if(stepRaw === "NRM") {
      // NRM step: keep whatever type was already set, or leave null for now
      // It will be inferred from the subsequent demag steps
      demagnetizationType = specimen.demagnetizationType;
    } else if(unit === "mT") {
      demagnetizationType = "alternating";
    } else if(unit === "C") {
      demagnetizationType = "thermal";
    } else {
      demagnetizationType = null;
    }

    if(demagnetizationType !== null) {
      specimen.demagnetizationType = demagnetizationType;
    }

    // Parse step value: NRM → 0
    var step = (stepRaw === "NRM") ? 0 : Number(stepRaw);
    if(isNaN(step)) return;

    // Moments in Am²
    var xRaw = Number(parts[3]);
    var yRaw = Number(parts[4]);
    var zRaw = Number(parts[5]);
    if(isNaN(xRaw) || isNaN(yRaw) || isNaN(zRaw)) return;

    // Convert Am² → µA/m using volume in cm³
    // moment [Am²] / (volume [cm³] × 1e-6 [m³/cm³]) × 1e6 [µA/m per A/m] = moment / volume_cm3
    var volumeM3 = specimen.volume * 1e-6;
    var factor   = 1e6 / volumeM3;

    var xInt = xRaw * factor;
    var yInt = yRaw * factor;
    var zInt = zRaw * factor;

    // Coordinate mapping: CryoMag → internal
    // (matching the Utrecht convention used in importUtrecht)
    var x = -yInt;
    var y =  zInt;
    var z = -xInt;

    specimen.steps.push({
      step: step.toString(),
      x: x,
      y: y,
      z: z,
      error: null,
      visible: true,
      selected: false
    });
  });

  // ── Fallback demagnetization type ────────────────────────────────────────────
  // If a specimen only has an NRM step, we cannot infer type; leave as null.
  // If type was set by any non-NRM step, it propagates to all steps of that specimen.

  // ── Push specimens with steps into the application ───────────────────────────
  Object.values(sitSpecimens).forEach(function(specimen) {
    if(specimen.steps.length === 0) return;
    specimens.push(specimen);
  });
}

function handleCryoThingImport(files) {
  const sitFiles = files.filter(file => file.name.toLowerCase().endsWith('.sit'));
  const meaFiles = files.filter(file => file.name.toLowerCase().endsWith('.mea'));

  sitFiles.forEach(sitFile => {
    const baseName = sitFile.name.replace(/\.sit$/i, '');
    const matchingMeaFile = meaFiles.find(meaFile => meaFile.name.replace(/\.mea$/i, '') === baseName);
    if (matchingMeaFile) {
      importCryoThing(sitFile, matchingMeaFile);
    } else {
      console.warn(`No matching .mea file found for ${sitFile.name}`);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const convertBtn = document.getElementById("convert-btn");
  const fileInput = document.getElementById("customFile");
  const outputFormat = document.getElementById("output-format-selection");
  const inputFormat = document.getElementById("format-selection");
  const appendInput = document.getElementById("append-input");
  const alsoColInput = document.getElementById("download-col-input");

  convertBtn.addEventListener("click", async () => {

    const files = Array.from(fileInput.files || []);
    if (files.length === 0) {
      alert("Please select a file first.");
      return;
    }

    if (!appendInput.checked) {
      specimens = [];
    }

    const inputFormatValue = inputFormat.value;
    if (inputFormatValue === 'importCryoThing') {
      const loadedFiles = await Promise.all(files.map(async file => ({
        name: file.name,
        data: await file.text()
      })));
      handleCryoThingImport(loadedFiles);
    } else if (typeof window[inputFormatValue] === "function") {
      // Report a file the importer refuses, rather than failing without a message
      const failures = [];
      const nBefore = specimens.length;
      for (const file of files) {
        const text = await file.text();
        try {
          window[inputFormatValue]({ name: file.name, data: text });
        } catch (error) {
          failures.push(file.name + ": " + (error && error.message ? error.message : error));
        }
      }
      if (failures.length > 0) {
        alert("These files could not be imported, so nothing was converted:\n\n" + failures.join("\n"));
        specimens.splice(nBefore);
        return;
      }
    } else {
      alert("Unknown input format: " + inputFormatValue);
      return;
    }

    // Export depending on output format
    const selected = outputFormat.value;
    if (typeof window[selected] === "function") {
      // Report an export that fails, rather than failing without a message
      try {
        await window[selected]();  // e.g. convert_UTRECHT()
        if (alsoColInput && alsoColInput.checked && selected !== "convert_APPLICATIONSAVE") {
          await convert_APPLICATIONSAVE();
        }
      } catch (error) {
        const formatName = outputFormat.options[outputFormat.selectedIndex].text;
        alert("The export to " + formatName + " failed:\n\n" + (error && error.message ? error.message : error));
        return;
      }
      fileInput.value = null;
    } else {
      alert("Unknown output format: " + selected);
    }
  });
});