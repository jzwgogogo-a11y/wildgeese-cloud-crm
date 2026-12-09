import { handleOtpRequest } from "../_auth.js";

export async function onRequestPost(context) {
  return handleOtpRequest(context);
}
