/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as authInternal from "../authInternal.js";
import type * as data from "../data.js";
import type * as files from "../files.js";
import type * as http from "../http.js";
import type * as lib_helpers from "../lib/helpers.js";
import type * as lib_inventory from "../lib/inventory.js";
import type * as lib_rbac from "../lib/rbac.js";
import type * as members from "../members.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  authInternal: typeof authInternal;
  data: typeof data;
  files: typeof files;
  http: typeof http;
  "lib/helpers": typeof lib_helpers;
  "lib/inventory": typeof lib_inventory;
  "lib/rbac": typeof lib_rbac;
  members: typeof members;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
