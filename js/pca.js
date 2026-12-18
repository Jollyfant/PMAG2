/*
 * File js/pca.js
 * Principal component analysis of demagnetization steps, shared by the Interpretation portal
 * and the converter (which re-makes the interpretations stored in imported MagIC and .dir files)
 */

var sortEigenvectors = function(eig) {

  /*
   * Function sortEigenvectors
   * sorts eigenvalues and corresponding eigenvectors from highest to lowest 
   */

  // Algorithm to sort eigenvalues and corresponding eigenvectors
  // as taken from the PmagPY library
  var t1 = 0;
  var t2 = 0;
  var t3 = 1;
  var ind1 = 0;
  var ind2 = 1;
  var ind3 = 2;

  // Normalize eigenvalues (impure)
  normalizeEigenValues(eig);

  //Determine what eigenvalues are largest and smallest
  eig.lambda.x.forEach(function(value, i) {

    // Find the largest eigenvalue
    if(value > t1) {
      t1 = value;
      ind1 = i;
    }

    // Find the smallest eigenvalue
    if(value < t3) {
      t3 = value;
      ind3 = i;
    }

  });

  // Middle eigenvector
  eig.lambda.x.forEach(function(value, i) {
    if(value !== t1 && value !== t3) {
      t2 = value;
      ind2 = i;
    }
  });

  // Sort eigenvectors
  return {
    "v1": new Array(eig.E.x[0][ind1], eig.E.x[1][ind1], eig.E.x[2][ind1]),
    "v2": new Array(eig.E.x[0][ind2], eig.E.x[1][ind2], eig.E.x[2][ind2]),
    "v3": new Array(eig.E.x[0][ind3], eig.E.x[1][ind3], eig.E.x[2][ind3]),
    "tau": new Array(t1, t2, t3)
  }

}

function normalizeEigenValues(eig) {

  /*
   * Function normalizeEigenValues
   * Modifies the eigen object in place and normalizes the eigenvalues to within [0, 1]
   */

  var trace = 0;

  // Get the trace of the matrix
  for(var i = 0; i < 3; i++) {
    trace += eig.lambda.x[i];
  }

  for(var i = 0; i < 3; i++) {
    eig.lambda.x[i] = eig.lambda.x[i] / trace;
  }

}

function makeInterpretations(options, selectedSteps, reference) {

  /*
   * Function makeInterpretation
   * Does a PCA interpretation on the selected steps
   */

  var anchored = options.anchored;
  var type = options.type;

  var centerMass = new Array(0, 0, 0);

  var vectors = selectedSteps.map(function(step) {
    return new Array(step.x, step.y, step.z);
  });

  // Vector of first & last step
  var firstVector = new Coordinates(...vectors[0]);

  // When anchoring we mirror the points and add them
  if(anchored) {
    vectors = vectors.concat(selectedSteps.map(function(step) {
      return new Array(-step.x, -step.y, -step.z);
    }));
  }

  var lastVector = new Coordinates(...vectors[vectors.length - 1]);

  // Transform to the center of mass (not needed when anchoring)
  if(!anchored) {

    for(var i = 0; i < vectors.length; i++) {
      for(var j = 0; j < 3; j++) {
        centerMass[j] += vectors[i][j] / selectedSteps.length;
      }
    }

    for(var i = 0; i < vectors.length; i++) {
      for(var j = 0; j < 3; j++) {
        vectors[i][j] = vectors[i][j] - centerMass[j];
      }
    }

  }

  // Library call (numeric.js) to get the eigenvector / eigenvalues
  try {
    var eig = sortEigenvectors(numeric.eig(TMatrix(vectors)));
  } catch(exception) {
    throw(new Exception("Could not calculate the eigenvectors."));
  }

  // Extract all the steps used in the interpretation
  var stepValues = selectedSteps.map(x => x.step)
  var centerMassCoordinates = new Coordinates(...centerMass);
  var directionVector = firstVector.subtract(lastVector);
  var intensity = directionVector.length;

  var vectorTAU1 = new Coordinates(...eig.v1);
  var vectorTAU3 = new Coordinates(...eig.v3);

  if(directionVector.dot(vectorTAU1) < 0) {
    vectorTAU1 = vectorTAU1.reflect();
  }

  // Determine what eigenvector to use (tau1 for directions; tau3 for planes)
  switch(type) {

    case "TAU1":

      // Calculation of maximum angle of deviation
      var s1 = Math.sqrt(eig.tau[0]);
      var MAD = Math.atan(Math.sqrt(eig.tau[1] + eig.tau[2]) / s1)  / RADIANS;

      // Get the dec/inc of the maximum eigenvector stored in v1
      var eigenVectorCoordinates = vectorTAU1;

      break;

    case "TAU3":

      // Calculation of maximum angle of deviation
      var s1 = Math.sqrt((eig.tau[2] / eig.tau[1]) + (eig.tau[2] / eig.tau[0]));
      var MAD = Math.atan(s1) / RADIANS;

      // Get the coordinates of the maximum eigenvector stored in v3
      var eigenVectorCoordinates = vectorTAU3;

      // Always take the negative pole by convention
      if(eigenVectorCoordinates.z > 0) {
        eigenVectorCoordinates = eigenVectorCoordinates.reflect();
      }

      break;

    default:
      throw(new Exception("Unknown interpretation type requested."));

  }

  if(isNaN(MAD)) {
    MAD = 0;
  }

  return {
    "component": {
      "coordinates": eigenVectorCoordinates,
      "centerMass": centerMassCoordinates
    },
    "intensity": intensity,
    "MAD": MAD
  }

}

function makeComponent(specimen, selectedSteps, options) {

  /*
   * Function makeComponent
   * Returns the interpretation of the given steps of a specimen: the principal component in specimen,
   * geographic and tectonic coordinates. Used when an interpretation is made in the portal and when the
   * interpretations stored in an imported file are re-made (MagIC, the old application's .dir).
   * options: type (TAU1 or TAU3), anchored, group
   */

  var PCA = makeInterpretations(options, selectedSteps, "specimen");

  // Rotate component to geographic coordinates
  var geoCoordinates = inReferenceCoordinates("geographic", specimen, PCA.component.coordinates);
  var geoMass = inReferenceCoordinates("geographic", specimen, PCA.component.centerMass);

  // Bug fix when rotating the TAU3 pole may no longer be always negative..
  if(options.type === "TAU3" && geoCoordinates.z > 0) {
    geoCoordinates = geoCoordinates.reflect();
  }

  // Rotate component to tectonic coordinates
  var tectCoordinates = inReferenceCoordinates("tectonic", specimen, PCA.component.coordinates);
  var tectMass = inReferenceCoordinates("tectonic", specimen, PCA.component.centerMass);

  // Bug fix when rotating the TAU3 pole may no longer be always negative..
  if(options.type === "TAU3" && tectCoordinates.z > 0) {
    tectCoordinates = tectCoordinates.reflect();
  }

  return {
    "steps": selectedSteps.map(x => x.step),
    "anchored": options.anchored,
    "type": options.type,
    "created": new Date().toISOString(),
    "group": options.group,
    "MAD": PCA.MAD,
    "intensity": PCA.intensity,
    "comment": null,
    "fitted": false,
    "specimen": PCA.component,
    "geographic": {"coordinates": geoCoordinates, "centerMass": geoMass},
    "tectonic": {"coordinates": tectCoordinates, "centerMass": tectMass},
    "version": __VERSION__,
  };

}
