#!/usr/bin/env node
/*
 * validate_json.mjs
 *
 * Validate a JSON file against a JSON Schema using Ajv. The script accepts
 * two command-line arguments: the path to the JSON file to validate and
 * the path to the corresponding schema. If the data is valid, the script
 * prints a success message. Otherwise it prints the validation errors
 * and exits with a non‑zero exit code. This is intended to be used by
 * other scripts in the pipeline to ensure agent outputs conform to
 * expected shapes before further processing.
 */

import fs from 'fs';
import Ajv from 'ajv';

const [,, dataFile, schemaFile] = process.argv;
if (!dataFile || !schemaFile) {
  console.error('Usage: validate_json.mjs <data.json> <schema.json>');
  process.exit(1);
}

try {
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const schema = JSON.parse(fs.readFileSync(schemaFile, 'utf8'));
  const ajv = new Ajv({ allErrors: true });
  const validate = ajv.compile(schema);
  const valid = validate(data);
  if (!valid) {
    console.error(`❌ JSON validation failed for ${dataFile}:`);
    for (const err of validate.errors) {
      console.error(` - ${err.instancePath} ${err.message}`);
    }
    process.exit(1);
  } else {
    // For brevity we print no output on success; callers can check exit code.
    process.exit(0);
  }
} catch (err) {
  console.error('Error reading or parsing files:', err.message);
  process.exit(1);
}