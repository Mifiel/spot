import { body, endpoint, request } from "@airtasker/spot";

@endpoint({
  method: "POST",
  path: "/upload"
})
class FileUploadEndpoint {
  @request
  request(
    @body({ contentType: "multipart/form-data" }) body: FileUploadBody
  ) {}
}

@endpoint({
  method: "POST", 
  path: "/form"
})
class FormEndpoint {
  @request
  request(
    @body({ contentType: "application/x-www-form-urlencoded" }) body: FormBody
  ) {}
}

@endpoint({
  method: "POST",
  path: "/text"
})
class TextEndpoint {
  @request
  request(
    @body({ contentType: "text/plain" }) body: string
  ) {}
}

@endpoint({
  method: "POST",
  path: "/json"
})
class JsonEndpoint {
  @request
  request(
    // Default behavior - should still use application/json
    @body body: JsonBody
  ) {}
}

interface FileUploadBody {
  file: File;
  description: string;
  category?: string;
}

interface FormBody {
  name: string;
  email: string;
  message: string;
}

interface JsonBody {
  name: string;
  data: any;
}
