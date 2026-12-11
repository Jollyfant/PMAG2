// Rows of the MagIC (data model 3.0) measurements and specimens tables, shared by the
// MagIC exports of the converter (convert_MAGIC) and of the MagIC page (exportMagIC)

const MAGIC_PROTOCOL_CODES = { thermal: "LP-DIR-T", alternating: "LP-DIR-AF" };
const MAGIC_STEP_CODES = { thermal: "LT-T-Z", alternating: "LT-AF-Z" };

// Method code of a thermal step below 0 °C (e.g. -196 °C, cooling in liquid nitrogen), written as in PmagPy for treat_temp below 273 K
const MAGIC_LOW_TEMPERATURE_CODE = "LT-LT-Z";
const MAGIC_STEP_UNITS = { thermal: "K", alternating: "T" };

// treat_temp of the steps without heating (the NRM and alternating field steps), as PmagPy writes it and Demag GUI reads it
const MAGIC_UNHEATED_TEMPERATURE = 273;

// Returns "thermal" or "alternating" for a type set by an importer or entered by the user (e.g. "AF"), or null
function getMagicDemagnetizationType(type) {
  const value = String(type).trim().toLowerCase();
  if (["thermal", "th", "t"].includes(value)) return "thermal";
  if (["alternating", "af", "a"].includes(value)) return "alternating";
  return null;
}

// Returns the type given by the label of one step (20mT, AF 40; 350C, T350, TT 350 as in CIT files), or null
function getMagicStepLabelType(label) {
  label = String(label).trim();
  if (/mT$/i.test(label) || /^AF/i.test(label)) return "alternating";
  if (/\d\s*(°|º)?C$/i.test(label) || /^(TT|TH|T)\s*\d/i.test(label)) return "thermal";
  return null;
}

// Returns the type of the first step whose label gives one, or null. A specimen can be demagnetized with
// alternating fields and then thermally (or the reverse): each such step keeps the type of its own label.
function getMagicDemagnetizationTypeFromSteps(steps) {
  for (const step of steps) {
    const type = getMagicStepLabelType(step.step);
    if (type !== null) return type;
  }
  return null;
}

// Returns the type of each step of a specimen: the type of its label, or else the type of the specimen
function getMagicStepTypes(specimen, type) {
  return specimen.steps.map(step => getMagicStepLabelType(step.step) || type);
}

// Returns the protocol method codes (LP-DIR-AF, LP-DIR-T) of the steps of a specimen with the given indices,
// or of all its steps, in the order they first occur
function getMagicProtocols(specimen, type, indices) {
  const types = getMagicStepTypes(specimen, type).filter((x, i) => !indices || indices.includes(i));
  return [...new Set(types.length > 0 ? types : [type])].map(x => MAGIC_PROTOCOL_CODES[x]);
}

// Returns a Map of each specimen with steps to its type: the importer's, or the one given by the step labels.
// The type of the other specimens is asked for them all; an answer that is not a type is asked again,
// and cancel leaves them out (type null).
function getMagicDemagnetizationTypes(specimens) {
  const types = new Map();
  const untyped = [];

  specimens.forEach(function(specimen) {
    if (!specimen.steps || specimen.steps.length === 0) return;
    const type = getMagicDemagnetizationType(specimen.demagnetizationType) || getMagicDemagnetizationTypeFromSteps(specimen.steps);
    if (type === null) untyped.push(specimen);
    types.set(specimen, type);
  });

  if (untyped.length === 0) return types;

  const names = (list) => list.slice(0, 5).map(x => x.name).join(", ") + (list.length > 5 ? ", ..." : "");

  const question =
    `${untyped.length} specimen(s) have no demagnetization type, and their step labels do not give one: ${names(untyped)}.\n\n` +
    "MagIC needs the type to describe each step: a temperature (thermal) or a peak alternating field (AF), " +
    "each with its own method code and unit.\n\n" +
    "Enter thermal or AF to use for all of these specimens and click OK. " +
    "Cancel leaves them out of the export. " +
    "To give specimens different types, set them in the interpretation portal before exporting.";

  let answer = prompt(question, "");
  let askedType = getMagicDemagnetizationType(answer);

  // An answer that is not a type (e.g. a typo) is asked again, so that only cancel leaves the specimens out
  while (answer !== null && askedType === null) {
    answer = prompt(`"${answer}" is not a demagnetization type. Enter thermal or AF, or cancel.\n\n` + question, "");
    askedType = getMagicDemagnetizationType(answer);
  }

  if (askedType === null) {
    notify("danger", `${untyped.length} specimen(s) without a demagnetization type were left out of the MagIC export: ${names(untyped)}.`);
  } else {
    // Thermal steps all at 200 °C or less, or alternating fields above 300 mT
    const unlikely = untyped.filter(function(specimen) {
      const values = specimen.steps.map(x => getMagicStepValue(x.step)).filter(x => !isNaN(x));
      if (values.length === 0) return false;
      const highest = Math.max(...values);
      return askedType === "thermal" ? highest <= 200 : highest > 300;
    });
    if (unlikely.length > 0) {
      notify("warning", `${unlikely.length} of the specimen(s) exported as ${askedType} have steps to ${askedType === "thermal" ? "200 or less" : "more than 300"}: ${names(unlikely)}. Check their demagnetization type.`);
    }
  }

  untyped.forEach(specimen => types.set(specimen, askedType));
  return types;
}

// Returns the first number in a step label (T350, 350C, 20mT, A20, -196): °C or mT.
// The NRM (NRM, an empty label, or a type without a number such as AF) is 0; other labels without a number are NaN.
// A minus sign is kept only when it starts the label (-196, -196C), so that a hyphen between a type and its
// number (TT-350) is not read as one.
function getMagicStepValue(step) {
  const label = String(step).trim();
  const number = label.match(/\d*\.?\d+/);
  if (number === null) return /^(NRM|N|AF|A|TH|T|)$/i.test(label) ? 0 : NaN;
  const isNegative = /^[-\u2212]\s*$/.test(label.slice(0, number.index));
  return isNegative ? -Number(number[0]) : Number(number[0]);
}

// Returns the specimen without the steps whose label gives no treatment (e.g. "nrn", or the Remasoft fit rows
// Cb, Cc and GC that the RS3 importer reads as steps), with their labels in unreadableSteps, or the specimen
// itself when every step can be read
function getMagicReadableSpecimen(specimen) {
  if (!specimen.steps) return specimen;
  const readable = specimen.steps.filter(step => !isNaN(getMagicStepValue(step.step)));
  if (readable.length === specimen.steps.length) return specimen;
  return Object.assign({}, specimen, {
    steps: readable,
    unreadableSteps: specimen.steps.filter(step => isNaN(getMagicStepValue(step.step))).map(step => String(step.step))
  });
}

// Returns the notes on a specimen for the description of its rows in the specimens table
function getMagicSpecimenNotes(specimen) {
  return specimen.unreadableSteps ? ["steps left out, as their labels give no treatment: " + specimen.unreadableSteps.join(", ")] : [];
}

// Warns about specimens whose steps without a treatment were left out, and those left with no step
function notifyMagicUnreadableSteps(specimens) {
  const affected = specimens.filter(x => x.unreadableSteps);
  if (affected.length === 0) return;
  const listed = affected.slice(0, 5).map(x => x.name + " (" + x.unreadableSteps.join(", ") + ")");
  notify("warning", `In ${affected.length} specimen(s) steps whose label gives no treatment were left out (each is noted in the description of the specimen): ${listed.join("; ")}${affected.length > 5 ? "; ..." : ""}.`);
  const empty = affected.filter(x => x.steps.length === 0);
  if (empty.length > 0) {
    notify("warning", `${empty.length} specimen(s) have no step with a treatment and were left out: ${empty.slice(0, 5).map(x => x.name).join(", ")}${empty.length > 5 ? ", ..." : ""}.`);
  }
}

// Converts a step value to MagIC units: °C to K, mT to T
function toMagicStep(type, value) {
  if (type === "thermal") return value + 273;
  return Number((value / 1000).toPrecision(12)); // avoids 0.007500000000000001
}

// Returns the alternating field of a step in mT. CIT files (format CALTECH) give AF levels in G (0.1 mT).
function getMagicFieldValue(specimen, value) {
  return (specimen && specimen.format === "CALTECH") ? Number((value / 10).toPrecision(12)) : value;
}

// Returns the treatment columns and method codes of a step: LT-NO for the NRM (a step of 0, or a first
// thermal step at room temperature), LT-LT-Z for a thermal step below 0 °C, LT-T-Z or LT-AF-Z otherwise.
// The type of the step is the type of its label, or else the type of the specimen.
function getMagicMeasurementTreatment(type, step, index, specimen) {
  const stepType = getMagicStepLabelType(step) || type;
  let value = getMagicStepValue(step);
  const protocol = MAGIC_PROTOCOL_CODES[stepType];

  // A label without a number is written without a treatment
  if (isNaN(value)) {
    return { type: stepType, value: value, treat_temp: "", treat_ac_field: "", method_codes: protocol };
  }

  if (stepType === "alternating") value = getMagicFieldValue(specimen, value);

  const isNRM = value === 0 || (stepType === "thermal" && index === 0 && value > 0 && value <= 25);
  const isLowTemperature = stepType === "thermal" && value < 0;
  const stepCode = isNRM ? "LT-NO" : (isLowTemperature ? MAGIC_LOW_TEMPERATURE_CODE : MAGIC_STEP_CODES[stepType]);

  return {
    type: stepType,
    value: value,
    treat_temp: (stepType === "thermal" && !isNRM) ? toMagicStep(stepType, value) : MAGIC_UNHEATED_TEMPERATURE,
    treat_ac_field: stepType === "alternating" ? toMagicStep(stepType, value) : 0,
    method_codes: stepCode + ":" + protocol
  };
}

// Returns the treatments of the steps of a specimen with the given indices, or of all its steps, other than the NRM
function getMagicTreatments(type, specimen, indices) {
  const treatments = [];
  specimen.steps.forEach(function(step, i) {
    if (indices && !indices.includes(i)) return;
    const treatment = getMagicMeasurementTreatment(type, step.step, i, specimen);
    if (treatment.treat_temp !== "") treatments.push(treatment);
  });
  return treatments;
}

// Returns the lowest and highest treatment (as in the measurements table) of the steps of a specimen
// with the given indices, or of all its steps. MagIC has one unit for the range, so a range over both
// alternating field and thermal steps is left empty and described instead (getMagicStepRangeNotes).
function getMagicStepRange(type, specimen, indices) {
  const treatments = getMagicTreatments(type, specimen, indices);
  const types = new Set(treatments.filter(x => !x.method_codes.startsWith("LT-NO")).map(x => x.type));
  if (types.size > 1) return { meas_step_min: "", meas_step_max: "", meas_step_unit: "" };
  const rangeType = types.size === 1 ? [...types][0] : type;
  const values = treatments.map(x => rangeType === "thermal" ? x.treat_temp : x.treat_ac_field);
  return {
    meas_step_min: values.length ? Math.min(...values) : "",
    meas_step_max: values.length ? Math.max(...values) : "",
    meas_step_unit: MAGIC_STEP_UNITS[rangeType]
  };
}

// Returns a note giving the steps of a range over both alternating field and thermal steps, or no note
function getMagicStepRangeNotes(type, specimen, indices) {
  const steps = getMagicTreatments(type, specimen, indices).filter(x => !x.method_codes.startsWith("LT-NO"));
  const af = steps.filter(x => x.type === "alternating").map(x => x.value);
  const thermal = steps.filter(x => x.type === "thermal").map(x => x.value);
  if (af.length === 0 || thermal.length === 0) return [];
  const range = (values, unit) => Math.min(...values) === Math.max(...values) ?
    `${Math.min(...values)} ${unit}` : `${Math.min(...values)}-${Math.max(...values)} ${unit}`;
  const includesNRM = getMagicTreatments(type, specimen, indices).some(x => x.method_codes.startsWith("LT-NO"));
  return [`steps over two demagnetization types, so no single step range: ${includesNRM ? "NRM, " : ""}alternating field ${range(af, "mT")} and thermal ${range(thermal, "°C")}`];
}

// The reference frames of the interpretations, with their MagIC tilt correction and method code
const MAGIC_REFERENCE_FRAMES = [
  { reference: "specimen", tiltCorrection: -1, code: "DA-DIR" },
  { reference: "geographic", tiltCorrection: 0, code: "DA-DIR-GEO" },
  { reference: "tectonic", tiltCorrection: 100, code: "DA-DIR-TILT" }
];

// Returns the rows of the specimens table for the interpretations of a specimen: one row per interpretation
// in specimen, geographic and (with bedding) tectonic coordinates. base holds the columns of every row.
// A plane fitted to a mean direction (McFadden & McElhinny, 1988) has a fitted line: it is not written
// as an interpretation, and the description of the plane gives its direction.
function getMagicInterpretationRows(specimen, type, base) {
  const isSet = (value) => value !== null && value !== undefined;
  const hasOrientation = isSet(specimen.coreAzimuth) && isSet(specimen.coreDip);
  const hasBedding = hasOrientation && isSet(specimen.beddingStrike) && isSet(specimen.beddingDip);
  const interpretations = specimen.interpretations || [];
  const components = [];
  const rows = [];

  // Notes on every row (worded as PmagPy's convert_2_magic.col writes them): steps left out of the measurements,
  // and interpretations that cannot be re-made
  const excluded = getMagicExcludedSteps(specimen, type);
  const specimenNotes = getMagicSpecimenNotes(specimen);
  const conflictNotes = (excluded.conflicts.length > 0 || excluded.ambiguous) ?
    ["the fits of this specimen cannot be re-made from the measurements: a step left out of one fit is used by " +
     "another, or steps with the same label cannot be told apart"] : [];

  interpretations.forEach(function(interpretation) {

    if (interpretation.fitted && interpretation.type === "TAU1") return;

    // Component names are unique per specimen (ChRM, ChRM_2, ...)
    const group = interpretation.group || "DEFAULT";
    const count = components.filter(x => x === group).length;
    components.push(group);

    let code = "DE-BFL";
    if (interpretation.type === "TAU3") code = "DE-BFP";
    else if (interpretation.anchored) code = "DE-BFL-A";

    // The steps of the interpretation that are among the measurements
    const indices = getMagicInterpretationSteps(specimen, interpretation).indices;
    const protocol = getMagicProtocols(specimen, type, indices).join(":");
    const notes = getMagicStepRangeNotes(type, specimen, indices);
    if (indices.length < interpretation.steps.length) {
      notes.push(`${interpretation.steps.length - indices.length} of the ${interpretation.steps.length} steps stored with the fit are not among the measurements`);
    }

    const row = Object.assign({}, base, getMagicStepRange(type, specimen, indices), {
      dir_comp: count === 0 ? group : group + "_" + (count + 1),
      dir_n_measurements: indices.length,
      result_quality: "g",
      software_packages: ("Paleomagnetism.org " + (interpretation.version || "")).trim()
    });

    if (isSet(interpretation.MAD) && !isNaN(interpretation.MAD)) {
      row[interpretation.anchored ? "dir_mad_anc" : "dir_mad_free"] = Number(Number(interpretation.MAD).toFixed(4));
    }

    // Angle between a free line and the center of mass of its steps
    const centerMass = interpretation.specimen.centerMass;
    if (code === "DE-BFL" && centerMass && literalToCoordinates(centerMass).length > 0) {
      const cosine = literalToCoordinates(interpretation.specimen.coordinates).unit().dot(literalToCoordinates(centerMass).unit());
      row.dir_dang = Number((Math.acos(Math.max(-1, Math.min(1, cosine))) / RADIANS).toFixed(4));
    }

    // The fitted line of this plane, if it was fitted to a mean direction
    const fitted = interpretations.find(x => x.fitted && x.type === "TAU1" && x.group === interpretation.group && x.steps.join() === interpretation.steps.join());

    MAGIC_REFERENCE_FRAMES.forEach(function(frame) {

      if (frame.reference === "geographic" && !hasOrientation) return;
      if (frame.reference === "tectonic" && !hasBedding) return;

      const direction = getMagicInterpretationCoordinates(specimen, interpretation, frame.reference).toVector(Direction);

      const frameNotes = [];
      if (interpretation.type === "TAU3") {
        frameNotes.push("pole to the best-fit plane " + (interpretation.anchored ? "through the origin" : "through the center of mass of the steps"));
      }
      if (fitted) {
        const fittedDirection = getMagicInterpretationCoordinates(specimen, fitted, frame.reference).toVector(Direction);
        frameNotes.push(`direction on this plane fitted to a mean direction (McFadden and McElhinny, 1988): ${fittedDirection.dec.toFixed(1)} / ${fittedDirection.inc.toFixed(1)}`);
      }
      if (interpretation.comment) frameNotes.push(String(interpretation.comment));

      rows.push(Object.assign({}, row, {
        dir_dec: Number(direction.dec.toFixed(4)),
        dir_inc: Number(direction.inc.toFixed(4)),
        dir_tilt_correction: frame.tiltCorrection,
        method_codes: [protocol, code, frame.code].join(":"),
        description: frameNotes.concat(specimenNotes, notes, conflictNotes).join("; ")
      }));

    });

  });

  return rows;
}

// Returns the steps (indices) an interpretation uses. Interpretations keep the labels of their steps, and only
// visible steps can be selected, so each label is matched in order to the next visible step with that label (or,
// without one, the next step with it). The steps are ambiguous when another visible step has one of the labels.
function getMagicInterpretationSteps(specimen, interpretation) {
  const indices = [];
  let from = 0;
  interpretation.steps.forEach(function(label) {
    const next = (visibleOnly) => specimen.steps.findIndex((step, i) => i >= from && step.step === label && (!visibleOnly || step.visible !== false));
    const index = next(true) >= 0 ? next(true) : next(false);
    if (index < 0) return;
    indices.push(index);
    from = index + 1;
  });
  const ambiguous = specimen.steps.some((step, i) => !indices.includes(i) && step.visible !== false && interpretation.steps.includes(step.step));
  return { indices: indices, ambiguous: ambiguous };
}

// Returns the steps (indices) that MagIC marks b, so that the interpretations can be re-made from the measurements:
// steps hidden in Paleomagnetism.org, and steps that an interpretation does not use although they are between its
// first and last step, or have a treatment within its range (a repeated step measured after it, for example).
// A step that an interpretation uses is not marked; if another interpretation skips it, it is a conflict,
// as are steps that cannot be told apart from those an interpretation uses. The treatments are compared as in
// the measurements table: the NRM (a step of 0, or a first thermal step at room temperature) is 0. A range is
// compared only with steps of the same demagnetization type (alternating field or thermal), and the NRM.
function getMagicExcludedSteps(specimen, type) {
  const skipped = new Set();
  const used = new Set();
  const treatments = specimen.steps.map((step, i) => getMagicMeasurementTreatment(type, step.step, i, specimen));
  const values = treatments.map(x => x.method_codes.startsWith("LT-NO") ? 0 : x.value);
  const stepTypes = treatments.map(x => x.method_codes.startsWith("LT-NO") ? "NRM" : x.type);
  let ambiguous = false;

  (specimen.interpretations || []).forEach(function(interpretation) {
    const steps = getMagicInterpretationSteps(specimen, interpretation);
    const indices = steps.indices;
    if (steps.ambiguous) ambiguous = true;
    if (indices.length === 0) return;
    indices.forEach(i => used.add(i));
    for (let i = Math.min(...indices); i <= Math.max(...indices); i++) {
      if (!indices.includes(i)) skipped.add(i);
    }
    // The range of each type (alternating field, thermal) among the steps of the interpretation; the NRM is
    // in the range of either type that starts at 0
    [...new Set(indices.map(i => stepTypes[i]))].forEach(function(rangeType) {
      const inRange = indices.filter(i => stepTypes[i] === rangeType || stepTypes[i] === "NRM").map(i => values[i]).filter(x => !isNaN(x));
      if (rangeType === "NRM" || inRange.length === 0) return;
      const low = Math.min(...inRange), high = Math.max(...inRange);
      values.forEach(function(value, i) {
        if (indices.includes(i) || isNaN(value)) return;
        if ((stepTypes[i] === rangeType || (stepTypes[i] === "NRM" && low === 0)) && value >= low && value <= high) skipped.add(i);
      });
    });
    // An interpretation of the NRM only
    if (indices.every(i => stepTypes[i] === "NRM")) {
      values.forEach((value, i) => { if (!indices.includes(i) && stepTypes[i] === "NRM") skipped.add(i); });
    }
  });

  const hidden = specimen.steps.map((step, i) => step.visible === false ? i : -1).filter(i => i >= 0);

  return {
    excluded: new Set([...skipped, ...hidden].filter(i => !used.has(i))),
    conflicts: [...skipped].filter(i => used.has(i)),
    ambiguous: ambiguous
  };
}

// Warns about specimens in which a step left out of one interpretation is used by another
function notifyMagicSkippedStepConflicts(names) {
  if (names.length === 0) return;
  notify("warning", `In ${names.length} specimen(s) an interpretation cannot be re-made from the MagIC measurements, because a step left out of one interpretation is used by another, or steps with the same label cannot be told apart (each interpretation is noted in its description): ${names.slice(0, 5).join(", ")}${names.length > 5 ? ", ..." : ""}.`);
}

// True when an interpretation of the specimen has steps that are not among its measurements
function hasMagicUnmatchedSteps(specimen) {
  return (specimen.interpretations || []).some(x => !(x.fitted && x.type === "TAU1") &&
    getMagicInterpretationSteps(specimen, x).indices.length < x.steps.length);
}

// Warns about specimens with an interpretation whose steps are not all among the measurements
function notifyMagicUnmatchedSteps(names) {
  if (names.length === 0) return;
  notify("warning", `In ${names.length} specimen(s) a step stored with an interpretation is not among the measurements, so the interpretation counts only the steps found (each interpretation is noted in its description): ${names.slice(0, 5).join(", ")}${names.length > 5 ? ", ..." : ""}.`);
}

// Returns the direction of an interpretation in a reference frame: as stored with the interpretation (editing the
// orientation of a specimen removes its interpretations), or rotated from specimen coordinates
function getMagicInterpretationCoordinates(specimen, interpretation, reference) {
  if (interpretation[reference] && interpretation[reference].coordinates) {
    return literalToCoordinates(interpretation[reference].coordinates);
  }
  const coordinates = inReferenceCoordinates(reference, specimen, literalToCoordinates(interpretation.specimen.coordinates));
  // Poles to planes are in the upper hemisphere
  return (interpretation.type === "TAU3" && coordinates.z > 0) ? coordinates.reflect() : coordinates;
}

// Warns about samples whose specimens (or copies of one specimen) have different orientations or bedding:
// the samples table holds one orientation per sample. Returns the samples, to be noted in their descriptions.
function notifyMagicOrientationConflicts(specimens, getSample) {
  const orientations = new Map();
  const conflicts = [];

  specimens.forEach(function(specimen) {
    const sample = getSample(specimen);
    const orientation = JSON.stringify([specimen.coreAzimuth, specimen.coreDip, specimen.beddingStrike, specimen.beddingDip]);
    if (!orientations.has(sample)) orientations.set(sample, orientation);
    else if (orientations.get(sample) !== orientation && !conflicts.includes(sample)) conflicts.push(sample);
  });

  // A specimen name that occurs more than once is exported as one specimen with the measurements of all copies
  const names = specimens.map(x => x.name);
  const repeated = [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
  if (repeated.length > 0) {
    notify("warning", `${repeated.length} specimen name(s) occur more than once: ${repeated.slice(0, 5).join(", ")}${repeated.length > 5 ? ", ..." : ""}. ` +
      "Their copies are exported as numbered experiments of one specimen. Give them distinct names if they are different specimens.");
  }

  if (conflicts.length === 0) return conflicts;

  notify("warning", `${conflicts.length} sample(s) have specimens (or copies of a specimen) with different orientations or bedding: ${conflicts.slice(0, 5).join(", ")}${conflicts.length > 5 ? ", ..." : ""}. ` +
    "The MagIC samples table holds the orientation of the first, so the geographic and tilt-corrected directions of the others do not follow from it (each sample is noted in its description). " +
    "Give these specimens distinct names and samples before exporting.");
  return conflicts;
}

// The description of a sample whose specimens have different orientations or bedding
const MAGIC_ORIENTATION_CONFLICT_NOTE = "its specimens (or copies of a specimen) have different orientations or bedding; this row has those of the first";

// Returns a function giving the site of a sample by one of PmagPy's sample naming conventions
// ("1", "2", "3", "4-Z", "5", "7-Z"), or null for an answer that is not one of them
function parseMagicSiteNaming(answer) {
  if (answer === null || answer === undefined) return null;
  const match = String(answer).trim().match(/^([1-57])(?:-(\d+))?$/);
  if (!match) return null;
  const convention = match[1];
  const z = Number(match[2]);
  if ((convention === "4" || convention === "7") && !(z > 0)) return null;
  const site = function(sample) {
    switch (convention) {
      case "1": return sample.slice(0, -1);
      case "2": return sample.replace(/^-+|-+$/g, "").split("-")[0];
      case "3": return sample.split(".")[0];
      case "4": return sample.slice(0, -z);
      case "7": return sample.slice(0, z);
      default: return sample;
    }
  };
  // A convention that leaves nothing of the name gives the sample name
  return sample => site(String(sample)) || String(sample);
}

// Asks how site names follow from the sample names, showing what the first sample name becomes under each
// convention (the numbers are PmagPy's). An answer that is not a convention is asked again; cancel makes
// each sample its own site.
function getMagicSiteNaming(sampleNames) {
  const samples = [...new Set((sampleNames || []).map(String))];
  const first = samples[0];
  const example = (convention) => first === undefined ? "" : ` (${first} → ${parseMagicSiteNaming(convention)(first)})`;
  const lastZ = 2;
  const firstZ = first === undefined ? 4 : Math.max(1, first.length - 2);

  const question =
    "MagIC groups samples into sites, and each sample needs one. " +
    "Choose how the site names follow from the sample names (the number is the naming convention, as in PmagPy)" +
    (first === undefined ? "" : `, shown with your first sample, ${first}`) + ":\n\n" +
    `5 — each sample is its own site${example("5")}\n` +
    `1 — site name, then one character for the sample${example("1")}\n` +
    `2 — site name, a hyphen, then the sample${example("2")}\n` +
    `3 — site name, a period, then the sample${example("3")}\n` +
    `4-Z — site name, then Z characters for the sample, e.g. 4-${lastZ}${example("4-" + lastZ)}\n` +
    `7-Z — the first Z characters are the site, e.g. 7-${firstZ}${example("7-" + firstZ)}\n\n` +
    "Enter a convention and click OK. Cancel makes each sample its own site.";

  let answer = prompt(question, "5");
  let naming = parseMagicSiteNaming(answer);

  // An answer that is not a convention (e.g. a typo, or 4 without Z) is asked again
  while (answer !== null && naming === null) {
    answer = prompt(`"${answer}" is not a naming convention. Enter one of 5, 1, 2, 3, 4-Z or 7-Z, or cancel.\n\n` + question, "5");
    naming = parseMagicSiteNaming(answer);
  }

  if (naming === null) naming = parseMagicSiteNaming("5");

  if (samples.length > 0) {
    const sites = new Set(samples.map(naming));
    notify("info", `${samples.length} sample(s) are exported in ${sites.size} site(s)${example(answer === null ? "5" : answer)}.`);
  }

  return naming;
}

// MagIC dip (the plunge of the specimen X axis) from the Paleomagnetism.org core dip, between -180 and 180
function getMagicDip(coreDip) {
  if (coreDip === null || coreDip === undefined || coreDip === "") return "";
  const dip = ((coreDip - 90 + 180) % 360 + 360) % 360 - 180;
  return roundToPrecisionOf(dip, coreDip);
}

// MagIC azimuth (0-360) from a Paleomagnetism.org azimuth or strike plus an offset, or "" when it is not set
function getMagicAzimuth(value, offset) {
  if (value === null || value === undefined || value === "") return "";
  return roundToPrecisionOf((((value + (offset || 0)) % 360) + 360) % 360, value);
}

// Returns the age columns of a site from the [age, ageMin, ageMax] of its specimens (Ma): their age (the mean
// when they differ) and the lowest and highest bounds, or empty columns without ages
function getMagicSiteAge(ages) {
  const numbers = (k) => ages.map(x => x[k]).filter(x => x !== null && x !== undefined && x !== "" && !isNaN(x)).map(Number);
  const age = numbers(0), low = numbers(1), high = numbers(2);
  if (age.length + low.length + high.length === 0) return { age: "", age_low: "", age_high: "", age_unit: "" };
  return {
    age: age.length === 0 ? "" : (new Set(age).size === 1 ? age[0] : age.reduce((a, b) => a + b) / age.length),
    age_low: low.length ? Math.min(...low) : "",
    age_high: high.length ? Math.max(...high) : "",
    age_unit: "Ma"
  };
}

// One location holds all sites of the export (MagIC requires each site to have one). A location is any
// collection of sites and holds the results that are means of site means, such as poles; other locations
// can be added to the export as additional rows.
const MAGIC_LOCATION_HEADER = [
  "location", "location_type", "geologic_classes", "lithologies", "lat_s", "lat_n", "lon_w", "lon_e",
  "age_low", "age_high", "age_unit", "method_codes", "citations", "software_packages", "description"
];

// Asks for the name of the location of the study. There is no default: a made-up name (or the file name)
// would go into MagIC unnoticed. An empty answer is asked again; cancel returns null and stops the export
function getMagicLocationName() {
  const question =
    "MagIC requires each site to belong to a location. A location is any collection of sites, and it is where " +
    "results that are means of site means, such as a paleomagnetic pole, are stored. " +
    "All sites of this export are put in one location for the study; other locations (e.g. one for each pole) " +
    "can be added to the export as additional rows.\n\n" +
    "Enter its name (for example the study area, a formation or a section, as named in the publication) " +
    "and click OK. Cancel stops the export.";
  let answer = prompt(question, "");
  while (answer !== null && answer.trim() === "") {
    answer = prompt("The location needs a name. Enter one, or cancel to stop the export.\n\n" + question, "");
  }
  return answer === null ? null : answer.trim();
}

// Returns the row of the study location from its specimens: latitude and longitude bounds (longitudes 0-360,
// across 0 when that spans less), ages, geology, lithology and the protocol codes
function getMagicLocationRow(name, specimens, protocols) {
  const isNumber = (x) => x !== null && x !== undefined && x !== "" && !isNaN(x);
  const positioned = specimens.filter(x => isNumber(x.latitude) && isNumber(x.longitude));
  const latitudes = positioned.map(x => Number(x.latitude));
  const wrap = (x) => (x % 360 < 0 ? x % 360 + 360 : x % 360);
  const longitudes = [...new Set(positioned.map(x => wrap(Number(x.longitude))))].sort((a, b) => a - b);

  // West and east bounds are on either side of the widest gap between longitudes
  let west = "", east = "";
  if (longitudes.length > 0) {
    let gap = longitudes[0] + 360 - longitudes[longitudes.length - 1];
    west = longitudes[0];
    east = longitudes[longitudes.length - 1];
    for (let i = 1; i < longitudes.length; i++) {
      if (longitudes[i] - longitudes[i - 1] > gap) {
        gap = longitudes[i] - longitudes[i - 1];
        west = longitudes[i];
        east = longitudes[i - 1];
      }
    }
  }

  const lows = specimens.flatMap(x => [x.ageMin, x.age]).filter(isNumber).map(Number);
  const highs = specimens.flatMap(x => [x.ageMax, x.age]).filter(isNumber).map(Number);

  return {
    location: name,
    location_type: determineLocationType(latitudes, positioned.map(x => x.longitude), specimens.map(x => x.level)),
    geologic_classes: getMagicGeologicClasses(specimens.map(x => x.geology)),
    lithologies: joinMagicValues(specimens.map(x => x.lithology)),
    lat_s: latitudes.length ? Math.min(...latitudes) : "",
    lat_n: latitudes.length ? Math.max(...latitudes) : "",
    lon_w: west,
    lon_e: east,
    age_low: lows.length ? Math.min(...lows) : "",
    age_high: highs.length ? Math.max(...highs) : "",
    age_unit: lows.length || highs.length ? "Ma" : "",
    method_codes: joinMagicValues(protocols),
    citations: "This study",
    software_packages: "Paleomagnetism.org " + __VERSION__,
    description: "All sites of the study"
  };
}

// Returns the mean of positions [latitude, longitude] as { lat, lon } (longitude 0-360), or null without positions
function getMagicMeanPosition(positions) {
  const valid = positions.filter(p => p[0] !== null && p[0] !== undefined && p[1] !== null && p[1] !== undefined);
  if (valid.length === 0) return null;
  let x = 0, y = 0, z = 0;
  valid.forEach(function([lat, lon]) {
    x += Math.cos(lat * RADIANS) * Math.cos(lon * RADIANS);
    y += Math.cos(lat * RADIANS) * Math.sin(lon * RADIANS);
    z += Math.sin(lat * RADIANS);
  });
  const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / RADIANS;
  const lon = ((Math.atan2(y, x) / RADIANS) + 360) % 360;
  return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
}

// Joins the distinct, non-empty values of a list with ":"
function joinMagicValues(values) {
  return [...new Set(values.filter(x => x !== null && x !== undefined && String(x).trim() !== "").map(String))].join(":");
}

// MagIC vocabulary value for a geologic class or type that is not given
const MAGIC_NOT_SPECIFIED = "Not Specified";

// Returns the geologic classes of a value or list of values, or "Not Specified" without any
function getMagicGeologicClasses(values) {
  return joinMagicValues([].concat(values)) || MAGIC_NOT_SPECIFIED;
}

// Lab formats that give magnetizations (A/m) without a specimen volume, and the volume (cc) their importers set
const MAGIC_ASSUMED_VOLUMES = { ANU: 10, JR5: 10, JR6: 10, CENIEH: 10, CENIEHREG: 10, MUNICH: 10, XIAN: 10, RS3: 1 };

// Returns the specimen volume in cc, or null when it is not given or was assumed on import
function getMagicVolume(specimen) {
  const volume = Number(specimen.volume);
  if (specimen.volume === null || specimen.volume === undefined || specimen.volume === "" || !(volume > 0)) return null;
  if (specimen.volumeAssumed || MAGIC_ASSUMED_VOLUMES[specimen.format] === volume) return null;
  return volume;
}

// Returns the magnetization of a step: magn_volume (A/m) and, with a specimen volume, the moment magn_moment
// and its components magn_x, magn_y, magn_z (Am²). Steps are in μA/m, or in pAm² for the Utrecht intensity bug.
// Specimens marked volumeAssumed were imported from moments with an assumed volume: they get the moment only
// (neither, when the volume cannot be read).
function getMagicMagnetization(specimen, step) {
  const volume = getMagicVolume(specimen);
  const length = Math.sqrt(step.x * step.x + step.y * step.y + step.z * step.z);
  let momentScale = null, volumeScale = null;
  if (specimen.volumeAssumed) {
    // moments read with an assumed volume: without a readable volume neither the moment nor the magnetization is known
    if (Number(specimen.volume) > 0) momentScale = 1E-12 * Number(specimen.volume);
  } else if (isUtrechtIntensityBug(specimen)) {
    momentScale = 1E-12;
    if (volume !== null) volumeScale = 1E-6 / volume;
  } else {
    volumeScale = 1E-6;
    if (volume !== null) momentScale = 1E-12 * volume;
  }
  return {
    magn_x: momentScale === null ? "" : momentScale * step.x,
    magn_y: momentScale === null ? "" : momentScale * step.y,
    magn_z: momentScale === null ? "" : momentScale * step.z,
    magn_moment: momentScale === null ? "" : momentScale * length,
    magn_volume: volumeScale === null ? "" : volumeScale * length
  };
}

// Returns a tab-delimited row of a MagIC table, in the order of its header
function getMagicRow(header, row) {
  return header.map(column => (row[column] === undefined || row[column] === null) ? "" : row[column]).join("\t");
}
