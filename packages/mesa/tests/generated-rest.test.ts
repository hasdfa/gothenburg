import * as rest from "../src/generated/rest/index.js"

describe("generated rest index", () => {
  it("re-exports the route catalog", () => {
    expect(rest.routes.whoami.path).toBe("/whoami")
    expect(rest.routes.apiKeys.revoke.method).toBe("DELETE")
    expect(rest.routes.repos.bulkTags.method).toBe("PATCH")
  })
})
