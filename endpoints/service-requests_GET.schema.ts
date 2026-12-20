import superjson from "superjson";
export type OutputType = { requests: Array<{id:string;reference:string;title:string;description:string|null;priority:string;status:string;customerName:string|null;categoryName:string|null;createdAt:Date;assignedTo:string|null;responseDueAt:Date|null;resolutionDueAt:Date|null}> };
export const getServiceRequests = async (init?:RequestInit):Promise<OutputType>=>{
 const response=await fetch("/_api/service-requests",{method:"GET",...init,headers:{...(init?.headers??{})}});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"Unable to load service requests")}
 return superjson.parse<OutputType>(await response.text());
};

