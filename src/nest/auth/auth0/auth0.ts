import jwt, { JwtPayload } from "jsonwebtoken";

import fs from 'fs';
import {conf} from "../../../conf/application.conf"

const secret = conf.auth?.auth0?.certFilePath ? fs.readFileSync(conf.auth?.auth0?.certFilePath) : "";

export const tokenVerifier = (token: string): JwtPayload => {
    try {
      const x = jwt.verify(token, secret);
      if (x.hasOwnProperty("exp")) {
        return x as JwtPayload;
      }
      else {
        throw new Error("Invalid token, no exp found", {cause: "No exp property found"});
      }
    } catch (error) {
      console.debug(error)
      throw new Error(`Invalid token ${error.message}`, {cause: error});
    }
}